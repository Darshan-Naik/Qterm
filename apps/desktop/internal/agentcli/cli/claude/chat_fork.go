package claude

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"

	"github.com/google/uuid"

	"qterm/internal/agentcli/core"
)

// Fork, rewind and the side chat all copy a transcript into a new session
// file: same conversation, fresh message ids, and the copy stops short of a
// user message when asked. The original is never edited, so the CLI view can
// still resume either one.

var (
	errNoTranscript = errors.New("The agent has no saved record of this conversation yet.")
	errNoMessage    = errors.New("Couldn’t find that message in the agent’s record of the conversation.")
)

// forkLine is what a fork needs to know about one transcript line.
type forkLine struct {
	Type        string          `json:"type"`
	UUID        string          `json:"uuid"`
	ParentUUID  string          `json:"parentUuid"`
	IsSidechain bool            `json:"isSidechain"`
	IsMeta      bool            `json:"isMeta"`
	Message     json.RawMessage `json:"message"`
}

// isTurn is a line of the main conversation: the chain a resume follows.
func (l forkLine) isTurn() bool {
	return (l.Type == "user" || l.Type == "assistant") && !l.IsSidechain
}

// typedText is what the user typed in a recorded message.
func (l forkLine) typedText() string {
	var msg struct {
		Content any `json:"content"`
	}
	if json.Unmarshal(l.Message, &msg) != nil {
		return ""
	}
	if s, ok := msg.Content.(string); ok {
		return s
	}
	parts := []string{}
	for _, b := range asBlocks(msg.Content) {
		if str(b["type"]) == "text" {
			parts = append(parts, str(b["text"]))
		}
	}
	return strings.Join(parts, "\n")
}

// ForkChat copies a conversation into a new session file beside it.
func (chatProvider) ForkChat(opts core.ChatForkOptions) (string, error) {
	path := transcriptPath(opts.Cwd, opts.ResumeID)
	if path == "" {
		return "", errNoTranscript
	}
	raw, err := readLines(path)
	if err != nil {
		return "", err
	}
	lines := make([]forkLine, len(raw))
	for i, b := range raw {
		_ = json.Unmarshal(b, &lines[i])
	}

	cut := len(raw)
	var keepTurn map[string]bool
	if opts.BeforeUUID != "" || strings.TrimSpace(opts.BeforeText) != "" {
		at := findUserLine(lines, opts.BeforeUUID, opts.BeforeText)
		if at < 0 {
			return "", errNoMessage
		}
		cut = at
		// Only what leads up to the target, past any summary: a branch an
		// earlier rewind left in the file isn't part of the conversation
		// being copied.
		keepTurn = turnsBefore(raw[:cut], lines[at].ParentUUID)
		if len(keepTurn) == 0 {
			return "", nil
		}
	}

	newID := uuid.NewString()
	remap := map[string]string{}
	for i := 0; i < cut; i++ {
		if id := lines[i].UUID; id != "" {
			remap[id] = uuid.NewString()
		}
	}

	var out bytes.Buffer
	for i := 0; i < cut; i++ {
		l := lines[i]
		if keepTurn != nil && l.isTurn() && !keepTurn[l.UUID] {
			continue
		}
		// A summary names the leaf of the whole file; cut short, it's stale.
		if keepTurn != nil && l.Type == "summary" {
			continue
		}
		b, err := rewriteLine(raw[i], newID, remap)
		if err != nil {
			continue
		}
		out.Write(b)
	}

	dest := filepath.Join(filepath.Dir(path), newID+".jsonl")
	tmp := dest + ".tmp"
	if err := os.WriteFile(tmp, out.Bytes(), 0o600); err != nil {
		return "", err
	}
	if err := os.Rename(tmp, dest); err != nil {
		_ = os.Remove(tmp)
		return "", err
	}
	return newID, nil
}

// turnsBefore is the messages of the conversation that ends at the line leaf.
func turnsBefore(raw [][]byte, leaf string) map[string]bool {
	var entries []transcriptEntry
	at := -1
	for _, line := range raw {
		var e transcriptEntry
		if json.Unmarshal(line, &e) != nil || !isChained(e.Type) || e.UUID == "" {
			continue
		}
		if e.UUID == leaf {
			at = len(entries)
		}
		entries = append(entries, e)
	}
	keep := map[string]bool{}
	for _, part := range conversationChains(entries, at) {
		for _, i := range part {
			if entries[i].isTurn() {
				keep[entries[i].UUID] = true
			}
		}
	}
	return keep
}

// DiscardChat removes a copy nobody will resume.
func (chatProvider) DiscardChat(cwd, resumeID string) error {
	path := transcriptPath(cwd, resumeID)
	if path == "" {
		return nil
	}
	return os.Remove(path)
}

// findUserLine is where the user message sits: by its id first, then the
// last message whose text holds the given text.
func findUserLine(lines []forkLine, id, text string) int {
	if id != "" {
		for i, l := range lines {
			if l.UUID == id && l.Type == "user" && !l.IsSidechain {
				return i
			}
		}
	}
	needle := strings.TrimSpace(text)
	if needle == "" {
		return -1
	}
	for i := len(lines) - 1; i >= 0; i-- {
		l := lines[i]
		if l.Type == "user" && !l.IsSidechain && !l.IsMeta && strings.Contains(l.typedText(), needle) {
			return i
		}
	}
	return -1
}

// rewriteLine moves one line to the new session, with its ids remapped.
func rewriteLine(line []byte, sessionID string, remap map[string]string) ([]byte, error) {
	dec := json.NewDecoder(bytes.NewReader(line))
	dec.UseNumber()
	var obj map[string]any
	if err := dec.Decode(&obj); err != nil {
		return nil, err
	}
	if _, ok := obj["sessionId"]; ok {
		obj["sessionId"] = sessionID
	}
	for _, key := range []string{"uuid", "parentUuid", "logicalParentUuid", "leafUuid"} {
		if old, ok := obj[key].(string); ok {
			if next, ok := remap[old]; ok {
				obj[key] = next
			}
		}
	}
	if meta, ok := obj["compactMetadata"].(map[string]any); ok {
		for _, key := range []string{"preservedSegment", "preservedMessages"} {
			if kept, ok := meta[key]; ok {
				meta[key] = remapIDs(kept, remap)
			}
		}
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(obj); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// remapIDs replaces every message id in a loosely typed value.
func remapIDs(v any, remap map[string]string) any {
	switch t := v.(type) {
	case string:
		if next, ok := remap[t]; ok {
			return next
		}
	case []any:
		for i := range t {
			t[i] = remapIDs(t[i], remap)
		}
	case map[string]any:
		for k := range t {
			t[k] = remapIDs(t[k], remap)
		}
	}
	return v
}

func readLines(path string) ([][]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var out [][]byte
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 256*1024), 64*1024*1024)
	for sc.Scan() {
		if len(bytes.TrimSpace(sc.Bytes())) == 0 {
			continue
		}
		out = append(out, append([]byte(nil), sc.Bytes()...))
	}
	return out, sc.Err()
}
