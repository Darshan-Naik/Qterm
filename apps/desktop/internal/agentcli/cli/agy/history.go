package agy

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/agentcli/core"
)

type agySessionAgg struct {
	id      string
	cwd     string
	title   string
	updated int64
	prompts []string
}

func agyCLIHome() string {
	return filepath.Join(core.UserHomeDir(), ".gemini", "antigravity-cli")
}

func agyHistoryPath() string {
	return filepath.Join(agyCLIHome(), "history.jsonl")
}

func agyBrainDir() string {
	return filepath.Join(agyCLIHome(), "brain")
}

func agyTranscriptPath(conversationID string) string {
	return filepath.Join(agyBrainDir(), conversationID, ".system_generated", "logs", "transcript_full.jsonl")
}

func (adapter) ListSessions(q core.SessionQuery) ([]core.Session, error) {
	byID := loadAgyHistory(agyHistoryPath())
	if len(byID) == 0 {
		return nil, nil
	}

	brainDir := agyBrainDir()
	brainExists := isDir(brainDir)
	query := strings.TrimSpace(q.Query)

	out := make([]core.Session, 0, len(byID))
	for id, agg := range byID {
		if brainExists && !pathExists(filepath.Join(brainDir, id)) {
			continue
		}
		updated := agg.updated
		if updated == 0 {
			if mt := core.MtimeMS(agyTranscriptPath(id)); mt > 0 {
				updated = mt
			} else if mt := core.MtimeMS(filepath.Join(brainDir, id)); mt > 0 {
				updated = mt
			}
		}
		title := agg.title
		if title == "" {
			title = "Untitled conversation"
		}
		preview := ""
		if query != "" {
			preview = title
			if !core.ContainsFold(title, query) && !core.ContainsFold(agg.cwd, query) && !core.ContainsFold(id, query) {
				matched := false
				for _, line := range agg.prompts {
					if core.ContainsFold(line, query) {
						preview = core.SnippetAround(line, query, 40)
						matched = true
						break
					}
				}
				if !matched {
					if snip := searchTranscript(agyTranscriptPath(id), query); snip != "" {
						preview = snip
					}
				}
			}
		}
		out = append(out, core.Session{
			ID:        id,
			CLI:       "agy",
			CLIName:   "Antigravity CLI",
			Title:     core.Clip(title, 80),
			Cwd:       agg.cwd,
			Preview:   core.Clip(preview, 120),
			UpdatedAt: updated,
		})
	}
	return core.FilterRank(out, q), nil
}

func (a adapter) Resume(sessionID string) (core.ResumeSpec, error) {
	sessionID = strings.TrimSpace(sessionID)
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
				CLI:       "agy",
				SessionID: s.ID,
				Title:     s.Title,
				Cwd:       s.Cwd,
				Command:   "agy --conversation " + core.ShellQuote(s.ID),
			}, nil
		}
	}
	return core.ResumeSpec{
		CLI:       "agy",
		SessionID: sessionID,
		Title:     "Antigravity conversation",
		Command:   "agy --conversation " + core.ShellQuote(sessionID),
	}, nil
}

func loadAgyHistory(path string) map[string]*agySessionAgg {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()

	byID := map[string]*agySessionAgg{}
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		var entry map[string]any
		if json.Unmarshal([]byte(line), &entry) != nil {
			continue
		}
		id, _ := entry["conversationId"].(string)
		cwd, _ := entry["workspace"].(string)
		id = strings.TrimSpace(id)
		cwd = strings.TrimSpace(cwd)
		if id == "" || cwd == "" {
			continue
		}
		ts := parseAgyTimeMS(entry["timestamp"])
		display, _ := entry["display"].(string)
		display = strings.TrimSpace(display)

		agg := byID[id]
		if agg == nil {
			agg = &agySessionAgg{
				id:      id,
				cwd:     cwd,
				updated: ts,
			}
			byID[id] = agg
		}
		if cwd != "" {
			agg.cwd = cwd
		}
		if ts > agg.updated {
			agg.updated = ts
		}
		if display != "" {
			agg.prompts = append(agg.prompts, display)
			if agg.title == "" || (!strings.HasPrefix(display, "/") && strings.HasPrefix(agg.title, "/")) {
				agg.title = display
			}
		}
	}
	return byID
}

func parseAgyTimeMS(v any) int64 {
	switch t := v.(type) {
	case float64:
		if t <= 0 {
			return 0
		}
		if t < 1e12 {
			return int64(t * 1000)
		}
		return int64(t)
	case int64:
		if t <= 0 {
			return 0
		}
		if t < 1_000_000_000_000 {
			return t * 1000
		}
		return t
	case string:
		return core.ParseTimeMS(strings.TrimSpace(t))
	default:
		return 0
	}
}

func searchTranscript(path, query string) string {
	f, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer f.Close()

	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	for sc.Scan() {
		line := sc.Text()
		if !core.ContainsFold(line, query) {
			continue
		}
		if text := extractTranscriptText(line, query); text != "" {
			return core.SnippetAround(text, query, 40)
		}
		return core.SnippetAround(line, query, 40)
	}
	return ""
}

func extractTranscriptText(line, query string) string {
	var row map[string]any
	if json.Unmarshal([]byte(line), &row) != nil {
		return ""
	}
	for _, key := range []string{"text", "content", "display", "message", "prompt"} {
		if s, ok := row[key].(string); ok && core.ContainsFold(s, query) {
			return s
		}
	}
	if msg, ok := row["message"].(map[string]any); ok {
		if s, ok := msg["content"].(string); ok && core.ContainsFold(s, query) {
			return s
		}
		if parts, ok := msg["content"].([]any); ok {
			for _, p := range parts {
				if pm, ok := p.(map[string]any); ok {
					if s, ok := pm["text"].(string); ok && core.ContainsFold(s, query) {
						return s
					}
				}
			}
		}
	}
	return ""
}

func isDir(path string) bool {
	st, err := os.Stat(path)
	return err == nil && st.IsDir()
}

func pathExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}
