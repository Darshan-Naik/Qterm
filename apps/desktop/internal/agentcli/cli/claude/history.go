package claude

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/filecache"
	"qterm/internal/sessionhandoff"
)

type claudePromptScan struct {
	cwd     string
	title   string
	prompts []string
}

var claudeHeaderCache = filecache.New[claudePromptScan](4000)

type sessionAgg struct {
	title   string
	cwd     string
	updated int64
	body    []string
}

func (adapter) ListSessions(q core.SessionQuery) ([]core.Session, error) {
	byID := map[string]*sessionAgg{}

	loadHistoryJSONL(byID)
	loadProjectTranscripts(byID)

	query := strings.TrimSpace(q.Query)
	out := make([]core.Session, 0, len(byID))
	for id, a := range byID {
		title := a.title
		if title == "" {
			title = "Claude session"
		}
		preview := title
		if query != "" {
			if !core.ContainsFold(title, query) && !core.ContainsFold(a.cwd, query) && !core.ContainsFold(id, query) {
				for _, line := range a.body {
					if core.ContainsFold(line, query) {
						preview = core.SnippetAround(line, query, 40)
						break
					}
				}
			}
		} else {
			preview = ""
		}
		out = append(out, core.Session{
			ID:        id,
			CLI:       "claude",
			CLIName:   "Claude Code",
			Title:     core.Clip(title, 80),
			Cwd:       a.cwd,
			Preview:   core.Clip(preview, 120),
			UpdatedAt: a.updated,
		})
	}
	return core.FilterRank(out, q), nil
}

func loadHistoryJSONL(byID map[string]*sessionAgg) {
	path := filepath.Join(core.UserHomeDir(), ".claude", "history.jsonl")
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()

	type row struct {
		Display   string `json:"display"`
		Timestamp int64  `json:"timestamp"`
		Project   string `json:"project"`
		SessionID string `json:"sessionId"`
	}

	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for sc.Scan() {
		line := sc.Bytes()
		if len(line) == 0 {
			continue
		}
		var r row
		if json.Unmarshal(line, &r) != nil || r.SessionID == "" {
			continue
		}
		a := byID[r.SessionID]
		if a == nil {
			a = &sessionAgg{cwd: r.Project}
			byID[r.SessionID] = a
		}
		if r.Project != "" {
			a.cwd = r.Project
		}
		disp := strings.TrimSpace(r.Display)
		if disp == "" {
			continue
		}
		a.body = append(a.body, disp)
		if a.title == "" || (!strings.HasPrefix(disp, "/") && strings.HasPrefix(a.title, "/")) {
			a.title = disp
		}
		ts := r.Timestamp
		if ts > 0 && ts < 1_000_000_000_000 {
			ts *= 1000
		}
		if ts > a.updated {
			a.updated = ts
		}
	}
}

func loadProjectTranscripts(byID map[string]*sessionAgg) {
	root := filepath.Join(core.UserHomeDir(), ".claude", "projects")
	entries, err := os.ReadDir(root)
	if err != nil {
		return
	}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		cwd := decodeClaudeProjectDir(e.Name())
		dir := filepath.Join(root, e.Name())
		files, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		for _, f := range files {
			if f.IsDir() || !strings.HasSuffix(f.Name(), ".jsonl") {
				continue
			}
			id := strings.TrimSuffix(f.Name(), ".jsonl")
			path := filepath.Join(dir, f.Name())
			a := byID[id]
			if a == nil {
				a = &sessionAgg{cwd: cwd}
				byID[id] = a
			}
			mt := core.MtimeMS(path)
			if mt > a.updated {
				a.updated = mt
			}
			if given := givenTitle(path); given != "" {
				a.title = given
			}
			if a.title != "" && len(a.body) > 0 && a.cwd != "" {
				continue
			}
			head := readHeader(path)
			// The folder's name can't be turned back into a path when that had
			// dashes in it; the record says where it was held.
			if a.cwd == "" || (a.cwd == cwd && head.cwd != "") {
				a.cwd = head.cwd
			}
			if a.title == "" && head.title != "" {
				a.title = head.title
			}
			if len(a.body) == 0 {
				a.body = head.prompts
			}
		}
	}
}

func decodeClaudeProjectDir(name string) string {
	// "-Users-foo-Documents-bar" → "/Users/foo/Documents/bar"
	if !strings.HasPrefix(name, "-") {
		return ""
	}
	path := "/" + strings.ReplaceAll(strings.TrimPrefix(name, "-"), "-", "/")
	if st, err := os.Stat(path); err == nil && st.IsDir() {
		return path
	}
	return ""
}

// headerPrompts is how many of a conversation's first prompts are kept to
// match a search against.
const headerPrompts = 12

// readHeader is what the history list shows of a transcript: all of it is in
// the first lines, so that is all that is read, and only when it changed.
func readHeader(path string) claudePromptScan {
	head, _, ok := claudeHeaderCache.Get(path, func() (claudePromptScan, bool) {
		return scanHeader(path), true
	})
	if !ok {
		return scanHeader(path)
	}
	return head
}

func scanHeader(path string) claudePromptScan {
	var out claudePromptScan
	f, err := os.Open(path)
	if err != nil {
		return out
	}
	defer f.Close()
	r := bufio.NewReaderSize(f, 64*1024)
	for len(out.prompts) < headerPrompts {
		// Not a Scanner: one line can be megabytes (a pasted image), and must
		// not end the read.
		line, err := r.ReadBytes('\n')
		if len(line) > 0 {
			out.take(line)
		}
		if err != nil {
			break
		}
	}
	if out.title == "" && len(out.prompts) > 0 {
		out.title = out.prompts[0]
	}
	return out
}

func (h *claudePromptScan) take(line []byte) {
	var row map[string]any
	if json.Unmarshal(line, &row) != nil {
		return
	}
	if h.cwd == "" {
		h.cwd, _ = row["cwd"].(string)
	}
	if typ, _ := row["type"].(string); typ != "" && typ != "user" {
		return
	}
	if isTrue(row["isMeta"]) || isTrue(row["isSidechain"]) {
		return
	}
	// A chat handed over from another agent opens with that conversation;
	// what the user wrote comes after it.
	text := sessionhandoff.StripInline(extractClaudeUserText(row))
	if text == "" {
		return
	}
	h.prompts = append(h.prompts, text)
	if h.title == "" && !strings.HasPrefix(text, "/") {
		h.title = text
	}
}

func extractClaudeUserText(row map[string]any) string {
	if s := strings.TrimSpace(core.FirstString(row, "text", "content", "message")); s != "" && !strings.HasPrefix(s, "{") {
		return s
	}
	msg, _ := row["message"].(map[string]any)
	if msg == nil {
		return ""
	}
	switch c := msg["content"].(type) {
	case string:
		return strings.TrimSpace(c)
	case []any:
		for _, part := range c {
			pm, ok := part.(map[string]any)
			if !ok {
				continue
			}
			if t, _ := pm["type"].(string); t != "" && t != "text" {
				continue
			}
			if s := strings.TrimSpace(core.FirstString(pm, "text")); s != "" {
				return s
			}
		}
	}
	return strings.TrimSpace(core.FirstString(msg, "text", "content"))
}

func (a adapter) Resume(sessionID string) (core.ResumeSpec, error) {
	if sessionID == "" {
		return core.ResumeSpec{}, core.ErrResumeUnsupported
	}
	sessions, err := a.ListSessions(core.SessionQuery{Query: sessionID, Limit: 50})
	if err != nil {
		return core.ResumeSpec{}, err
	}
	for _, s := range sessions {
		if s.ID == sessionID {
			return core.ResumeSpec{
				CLI:       "claude",
				SessionID: s.ID,
				Title:     s.Title,
				Cwd:       s.Cwd,
				Command:   "claude --resume " + core.ShellQuote(s.ID),
			}, nil
		}
	}
	return core.ResumeSpec{
		CLI:       "claude",
		SessionID: sessionID,
		Title:     "Claude session",
		Command:   "claude --resume " + core.ShellQuote(sessionID),
	}, nil
}
