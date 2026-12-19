package claude

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/chatimage"
)

// Reading a conversation back from the agent's own transcript, so a resumed
// chat opens on what was said before.

var safeSessionID = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)

func projectsDir() string {
	return filepath.Join(core.UserHomeDir(), ".claude", "projects")
}

// encodeProjectPath is how the CLI names a cwd's folder under projects/:
// every character but letters, digits and "-" becomes "-".
func encodeProjectPath(p string) string {
	var b strings.Builder
	for _, r := range p {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' {
			b.WriteRune(r)
		} else {
			b.WriteByte('-')
		}
	}
	return b.String()
}

// transcriptPath finds a session's transcript, or "" when the agent has none.
// It is filed under the cwd it started in, which may not be this one (a
// session that moved), so every project folder is a fallback.
func transcriptPath(cwd, sessionID string) string {
	if !safeSessionID.MatchString(sessionID) {
		return ""
	}
	name := sessionID + ".jsonl"
	root := projectsDir()
	if cwd != "" {
		for _, dir := range []string{cwd, resolvedPath(cwd)} {
			p := filepath.Join(root, encodeProjectPath(dir), name)
			if st, err := os.Stat(p); err == nil && !st.IsDir() {
				return p
			}
		}
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		return ""
	}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		p := filepath.Join(root, e.Name(), name)
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p
		}
	}
	return ""
}

// resolvedPath follows symlinks (macOS /tmp is /private/tmp), which is the
// path the CLI files the session under.
func resolvedPath(p string) string {
	if r, err := filepath.EvalSymlinks(p); err == nil {
		return r
	}
	return p
}

// transcriptEntry is one recorded message.
type transcriptEntry struct {
	Type          string          `json:"type"`
	UUID          string          `json:"uuid"`
	ParentUUID    string          `json:"parentUuid"`
	IsSidechain   bool            `json:"isSidechain"`
	IsMeta        bool            `json:"isMeta"`
	Message       json.RawMessage `json:"message"`
	ToolUseResult json.RawMessage `json:"toolUseResult"`
}

// readTranscript returns the conversation as it stands: the chain from the
// latest message back to its start. Rewound or abandoned branches stay in
// the file but aren't on that chain.
func readTranscript(path string) ([]transcriptEntry, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var all []transcriptEntry
	byID := map[string]int{}
	leaf := -1
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 256*1024), 64*1024*1024)
	for sc.Scan() {
		line := sc.Bytes()
		if len(line) == 0 {
			continue
		}
		var e transcriptEntry
		if json.Unmarshal(line, &e) != nil || e.UUID == "" {
			continue
		}
		switch e.Type {
		case "user", "assistant", "system", "attachment", "progress":
		default:
			continue
		}
		byID[e.UUID] = len(all)
		all = append(all, e)
		if (e.Type == "user" || e.Type == "assistant") && !e.IsSidechain {
			leaf = len(all) - 1
		}
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	if leaf < 0 {
		return nil, nil
	}
	chain := []transcriptEntry{}
	seen := map[string]bool{}
	for i := leaf; i >= 0; {
		e := all[i]
		if seen[e.UUID] {
			break
		}
		seen[e.UUID] = true
		chain = append(chain, e)
		next, ok := byID[e.ParentUUID]
		if e.ParentUUID == "" || !ok {
			break
		}
		i = next
	}
	out := make([]transcriptEntry, 0, len(chain))
	for i := len(chain) - 1; i >= 0; i-- {
		e := chain[i]
		if (e.Type == "user" || e.Type == "assistant") && !e.IsSidechain && !e.IsMeta {
			out = append(out, e)
		}
	}
	return out, nil
}

// LoadChatHistory reads a past conversation as timeline items.
func (chatProvider) LoadChatHistory(cwd, resumeID string) ([]chat.Item, error) {
	path := transcriptPath(cwd, resumeID)
	if path == "" {
		return nil, nil
	}
	entries, err := readTranscript(path)
	if err != nil {
		return nil, err
	}
	return transcriptItems(entries), nil
}

func transcriptItems(entries []transcriptEntry) []chat.Item {
	items := []chat.Item{}
	index := map[string]int{}
	emit := func(it chat.Item) {
		if at, ok := index[it.ID]; ok {
			items[at] = it
			return
		}
		index[it.ID] = len(items)
		items = append(items, it)
	}
	tools := newToolTracker(emit)
	for _, e := range entries {
		var msg struct {
			Content any `json:"content"`
		}
		if len(e.Message) > 0 {
			_ = json.Unmarshal(e.Message, &msg)
		}
		blocks := asBlocks(msg.Content)
		switch e.Type {
		case "user":
			var structured any
			if len(e.ToolUseResult) > 0 {
				_ = json.Unmarshal(e.ToolUseResult, &structured)
			}
			userItems(e.UUID, blocks, structured, tools, emit)
		case "assistant":
			for i, b := range blocks {
				id := e.UUID + ":" + strconv.Itoa(i)
				switch str(b["type"]) {
				case "text":
					text := str(b["text"])
					// Written by the harness in the agent's name when it
					// had nothing to say; not something the agent said.
					if strings.TrimSpace(text) == "" || strings.TrimSpace(text) == "No response requested." {
						continue
					}
					emit(chat.Item{Kind: "assistant", ID: id, Text: text})
				case "thinking":
					if text := str(b["thinking"]); strings.TrimSpace(text) != "" {
						emit(chat.Item{Kind: "thinking", ID: id, Text: text})
					}
				case "tool_use":
					tools.started(b, "")
				}
			}
		}
	}
	tools.stopAll()
	for i := range items {
		items[i].Streaming = false
	}
	return items
}

// userItems maps one message recorded under the user's role. Images and PDFs
// the user attached ride on its first text, or stand alone when it had none.
func userItems(uuid string, blocks []jsonObj, structured any, tools *toolTracker, emit func(chat.Item)) {
	attached := 0
	var thumbs, fulls []string
	for _, b := range blocks {
		if t := str(b["type"]); t == "image" || t == "document" {
			attached++
			src := rec(b["source"])
			if t == "image" && str(src["type"]) == "base64" {
				if p, ok := chatimage.Of(str(src["media_type"]), str(src["data"])); ok {
					thumbs = append(thumbs, p.Thumb)
					fulls = append(fulls, p.Full)
				}
			}
		}
	}
	shown := attached == 0
	for i, b := range blocks {
		switch str(b["type"]) {
		case "tool_result":
			tools.finished(b, structured)
			continue
		case "text":
		default:
			continue
		}
		id := uuid + ":" + strconv.Itoa(i)
		text := str(b["text"])
		what, ok := classifyUserText(text)
		if !ok {
			continue
		}
		switch what.kind {
		case "task-notification":
			if task, ok := taskItemFromNotification(text, id); ok {
				emit(task)
			}
		case "notice":
			emit(chat.Item{Kind: "notice", ID: id, Tone: "info", Text: what.text})
		case "user":
			it := chat.Item{Kind: "user", ID: id, Text: what.text, UUID: uuid}
			if !shown {
				shown = true
				it.ImageCount = attached
				it.Thumbnails, it.Images = thumbs, fulls
			}
			emit(it)
		default:
			emit(chat.Item{Kind: what.kind, ID: id, Text: what.text})
		}
	}
	if !shown {
		emit(chat.Item{
			Kind: "user", ID: uuid + ":attachments", UUID: uuid, ImageCount: attached,
			Thumbnails: thumbs, Images: fulls,
		})
	}
}
