package claude

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/agentcli/core"
)

func claudeHome() string {
	return filepath.Dir(projectsDir())
}

// TranscriptPath is where the CLI keeps a session's conversation, or "".
func (adapter) TranscriptPath(cwd, sessionID string) string {
	return transcriptPath(cwd, sessionID)
}

// DeleteSession removes everything the CLI keeps about one session, so it
// can't be found, resumed or recalled afterwards: the transcript wherever it
// is filed (a session can outlive a move of its cwd, and ids are unique), its
// sidecar of sub-agent transcripts, its file checkpoints, its env snapshot,
// its todos, and its prompts in the up-arrow history.
func (adapter) DeleteSession(sessionID string) (bool, error) {
	if !safeSessionID.MatchString(sessionID) {
		return false, fmt.Errorf("invalid session id")
	}
	deleted := false
	remove := func(path string) {
		if _, err := os.Lstat(path); err != nil {
			return
		}
		if os.RemoveAll(path) == nil {
			deleted = true
		}
	}
	if entries, err := os.ReadDir(projectsDir()); err == nil {
		for _, e := range entries {
			if !e.IsDir() {
				continue
			}
			dir := filepath.Join(projectsDir(), e.Name())
			remove(filepath.Join(dir, sessionID+".jsonl"))
			remove(filepath.Join(dir, sessionID))
		}
	}
	home := claudeHome()
	remove(filepath.Join(home, "file-history", sessionID))
	remove(filepath.Join(home, "session-env", sessionID))
	if entries, err := os.ReadDir(filepath.Join(home, "todos")); err == nil {
		for _, e := range entries {
			if strings.HasPrefix(e.Name(), sessionID+"-") {
				remove(filepath.Join(home, "todos", e.Name()))
			}
		}
	}
	if dropPromptHistory(filepath.Join(home, "history.jsonl"), sessionID) {
		deleted = true
	}
	return deleted, nil
}

// dropPromptHistory takes a session's lines out of the CLI's prompt history.
// Every running CLI appends to that one file, so it is replaced only if it
// didn't grow while the lines were being taken out; otherwise it is read
// again.
func dropPromptHistory(path, sessionID string) bool {
	needle := []byte(sessionID)
	for attempt := 0; attempt < 3; attempt++ {
		before, err := os.Stat(path)
		if err != nil {
			return false
		}
		data, err := os.ReadFile(path)
		if err != nil || !bytes.Contains(data, needle) {
			return false
		}
		lines := bytes.Split(data, []byte("\n"))
		kept := make([][]byte, 0, len(lines))
		dropped := false
		for _, line := range lines {
			if bytes.Contains(line, needle) {
				var row struct {
					SessionID string `json:"sessionId"`
				}
				if json.Unmarshal(line, &row) == nil && row.SessionID == sessionID {
					dropped = true
					continue
				}
			}
			kept = append(kept, line)
		}
		if !dropped {
			return false
		}
		tmp := fmt.Sprintf("%s.%d.tmp", path, os.Getpid())
		if err := os.WriteFile(tmp, bytes.Join(kept, []byte("\n")), before.Mode().Perm()); err != nil {
			_ = os.Remove(tmp)
			return false
		}
		if st, err := os.Stat(path); err != nil || st.Size() != int64(len(data)) {
			_ = os.Remove(tmp)
			continue
		}
		if err := os.Rename(tmp, path); err != nil {
			_ = os.Remove(tmp)
			return false
		}
		return true
	}
	return false
}

// TranscriptFiles is every conversation file under projects/.
func (adapter) TranscriptFiles() []string {
	var out []string
	dirs, err := os.ReadDir(projectsDir())
	if err != nil {
		return out
	}
	for _, d := range dirs {
		if !d.IsDir() {
			continue
		}
		dir := filepath.Join(projectsDir(), d.Name())
		files, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		for _, f := range files {
			if !f.IsDir() && strings.HasSuffix(f.Name(), ".jsonl") {
				out = append(out, filepath.Join(dir, f.Name()))
			}
		}
	}
	return out
}

// TranscriptSession describes the session a transcript holds.
func (adapter) TranscriptSession(path string) (core.Session, bool) {
	id := strings.TrimSuffix(filepath.Base(path), ".jsonl")
	if !safeSessionID.MatchString(id) {
		return core.Session{}, false
	}
	head := readHeader(path)
	title, cwd := givenTitle(path), head.cwd
	if title == "" {
		title = head.title
	}
	if cwd == "" {
		cwd = decodeClaudeProjectDir(filepath.Base(filepath.Dir(path)))
	}
	if title == "" {
		title = "Claude session"
	}
	return core.Session{
		ID:        id,
		CLI:       "claude",
		CLIName:   "Claude Code",
		Title:     core.Clip(title, 80),
		Cwd:       cwd,
		UpdatedAt: core.MtimeMS(path),
	}, true
}
