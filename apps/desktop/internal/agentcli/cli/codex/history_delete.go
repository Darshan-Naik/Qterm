package codex

import (
	"bytes"
	"context"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"qterm/internal/agentcli/core"
)

// TranscriptPath is the rollout file holding a thread, or "".
func (adapter) TranscriptPath(_ string, sessionID string) string {
	if !rolloutIDRe.MatchString(sessionID) {
		return ""
	}
	return findRollout(sessionID)
}

// runCodexDelete runs the CLI's delete; swapped out in tests.
var runCodexDelete = func(bin, sessionID string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	return exec.CommandContext(ctx, bin, "delete", "--force", sessionID).Run()
}

// DeleteSession erases a thread through the CLI's own delete, which also
// clears its index and state databases. Without the CLI (or when it refuses)
// the rollout file and its index lines go by hand.
func (a adapter) DeleteSession(sessionID string) (bool, error) {
	if m := rolloutIDRe.FindString(sessionID); m == "" || m != sessionID {
		return false, fmt.Errorf("invalid session id")
	}
	if bin, ok := a.Available(); ok && runCodexDelete(bin, sessionID) == nil {
		return true, nil
	}
	deleted := false
	if path := findRollout(sessionID); path != "" && os.Remove(path) == nil {
		deleted = true
	}
	if dropIndexLines(filepath.Join(home(), "session_index.jsonl"), sessionID) {
		deleted = true
	}
	if dropIndexLines(filepath.Join(home(), "history.jsonl"), sessionID) {
		deleted = true
	}
	return deleted, nil
}

// dropIndexLines rewrites an append-only index without the thread's lines,
// only if nothing was appended meanwhile.
func dropIndexLines(path, sessionID string) bool {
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
		for _, line := range lines {
			if !bytes.Contains(line, needle) {
				kept = append(kept, line)
			}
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

// TranscriptFiles is every rollout file under sessions/.
func (adapter) TranscriptFiles() []string {
	var out []string
	_ = filepath.WalkDir(filepath.Join(home(), "sessions"), func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		base := d.Name()
		if strings.HasPrefix(base, "rollout-") && strings.HasSuffix(base, ".jsonl") {
			out = append(out, path)
		}
		return nil
	})
	return out
}

// TranscriptSession describes the thread a rollout holds.
func (adapter) TranscriptSession(path string) (core.Session, bool) {
	meta := scanRollout(path)
	id := meta.id
	if id == "" {
		if m := rolloutIDRe.FindStringSubmatch(filepath.Base(path)); len(m) > 1 {
			id = m[1]
		}
	}
	if id == "" {
		return core.Session{}, false
	}
	title := strings.TrimSpace(meta.title)
	if title == "" {
		title = "Codex session"
	}
	updated := meta.updated
	if updated == 0 {
		updated = core.MtimeMS(path)
	}
	return core.Session{
		ID:        id,
		CLI:       "codex",
		CLIName:   "Codex",
		Title:     core.Clip(title, 80),
		Cwd:       meta.cwd,
		UpdatedAt: updated,
	}, true
}
