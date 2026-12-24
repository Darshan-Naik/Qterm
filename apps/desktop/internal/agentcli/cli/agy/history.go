package agy

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/sessionhandoff"
)

type agySessionAgg struct {
	id      string
	cwd     string
	title   string
	updated int64
	prompts []string
}

func (a *agySessionAgg) session(preview string) core.Session {
	title := a.title
	if title == "" {
		title = untitledConversation
	}
	return core.Session{
		ID:        a.id,
		CLI:       "agy",
		CLIName:   "Antigravity CLI",
		Title:     core.Clip(title, 80),
		Cwd:       a.cwd,
		Preview:   core.Clip(preview, 120),
		UpdatedAt: a.updated,
	}
}

const (
	untitledConversation = "Untitled conversation"
	deleteTimeout        = 30 * time.Second
)

// safeConversationID keeps an id from naming a path outside the brain folder.
var safeConversationID = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]*$`)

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
	byID := loadAgyConversations()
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
			title = untitledConversation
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
		shown := *agg
		shown.title, shown.updated = title, updated
		out = append(out, shown.session(preview))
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

// loadAgyConversations is every conversation the CLI keeps. Its prompt log
// has the ones held in a terminal; those held in a chat are only in its list
// of saved ones.
// Read again only when one of the two changed; callers must not write to it.
func loadAgyConversations() map[string]*agySessionAgg {
	key := fileStamp(agyHistoryPath()) + "|" + fileStamp(agySavedPath())
	agyConversations.Lock()
	defer agyConversations.Unlock()
	if agyConversations.key != key {
		agyConversations.key, agyConversations.byID = key, readAgyConversations()
	}
	return agyConversations.byID
}

var agyConversations struct {
	sync.Mutex
	key  string
	byID map[string]*agySessionAgg
}

func fileStamp(path string) string {
	st, err := os.Stat(path)
	if err != nil {
		return path
	}
	return fmt.Sprintf("%s:%d:%d", path, st.Size(), st.ModTime().UnixNano())
}

func readAgyConversations() map[string]*agySessionAgg {
	byID := loadAgyHistory(agyHistoryPath())
	if byID == nil {
		byID = map[string]*agySessionAgg{}
	}
	addAgySaved(byID, agySavedPath())
	return byID
}

// agySavedPath is the CLI's cached list of saved conversations.
func agySavedPath() string {
	return filepath.Join(agyCLIHome(), "cache", "conversation_metadata.json")
}

// addAgySaved adds the saved conversations the prompt log doesn't have. The
// file is the CLI's own cache, so anything unexpected in it is skipped.
func addAgySaved(byID map[string]*agySessionAgg, path string) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return
	}
	var file struct {
		Conversations map[string]json.RawMessage `json:"conversations"`
	}
	if json.Unmarshal(raw, &file) != nil {
		return
	}
	for id, rawEntry := range file.Conversations {
		var entry struct {
			IsInternal bool `json:"is_internal"`
			Summary    struct {
				Title         string   `json:"Title"`
				Preview       string   `json:"Preview"`
				NumSteps      int      `json:"NumSteps"`
				WorkspaceURIs []string `json:"WorkspaceURIs"`
				UpdatedAt     any      `json:"UpdatedAt"`
			} `json:"summary"`
		}
		// Not its own housekeeping, nor ones opened but never written to.
		if byID[id] != nil || json.Unmarshal(rawEntry, &entry) != nil || entry.IsInternal ||
			entry.Summary.NumSteps == 0 || len(entry.Summary.WorkspaceURIs) == 0 {
			continue
		}
		cwd := folderOfURI(entry.Summary.WorkspaceURIs[0])
		if cwd == "" {
			continue
		}
		title := strings.TrimSpace(entry.Summary.Title)
		if title == "" {
			title = strings.TrimSpace(sessionhandoff.StripInline(entry.Summary.Preview))
		}
		byID[id] = &agySessionAgg{id: id, cwd: cwd, title: title, updated: parseAgyTimeMS(entry.Summary.UpdatedAt)}
	}
}

func folderOfURI(uri string) string {
	u, err := url.Parse(uri)
	if err != nil || u.Scheme != "file" {
		return ""
	}
	return u.Path
}

// TranscriptPath is the file a conversation's messages are in.
func (adapter) TranscriptPath(_, sessionID string) string {
	if !safeConversationID.MatchString(sessionID) {
		return ""
	}
	if p := agyTranscriptPath(sessionID); pathExists(p) {
		return p
	}
	return ""
}

// TranscriptFiles is every conversation's file.
func (adapter) TranscriptFiles() []string {
	entries, err := os.ReadDir(agyBrainDir())
	if err != nil {
		return nil
	}
	var out []string
	for _, e := range entries {
		if p := agyTranscriptPath(e.Name()); e.IsDir() && pathExists(p) {
			out = append(out, p)
		}
	}
	return out
}

// TranscriptSession describes the conversation a file holds. False for one
// the CLI doesn't list (a sub-agent's, its own housekeeping).
func (adapter) TranscriptSession(path string) (core.Session, bool) {
	id := strings.TrimPrefix(path, agyBrainDir()+string(filepath.Separator))
	id, _, _ = strings.Cut(id, string(filepath.Separator))
	agg := loadAgyConversations()[id]
	if agg == nil {
		return core.Session{}, false
	}
	return agg.session(""), true
}

// DeleteSession has the CLI erase one conversation, which also takes it out
// of the CLI's own lists.
func (adapter) DeleteSession(sessionID string) (bool, error) {
	if !safeConversationID.MatchString(sessionID) || !pathExists(filepath.Join(agyBrainDir(), sessionID)) {
		return false, nil
	}
	bin, ok := core.LookPath([]string{"agy"})
	if !ok {
		bin = agyInstallPath()
	}
	ctx, cancel := context.WithTimeout(context.Background(), deleteTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, "conversations", "clean", "--yes", sessionID)
	cmd.Env = append(os.Environ(), agyDisableUpdate+"=true")
	if out, err := cmd.CombinedOutput(); err != nil {
		return false, fmt.Errorf("Couldn't delete the conversation. %s", strings.TrimSpace(string(out)))
	}
	return true, nil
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
