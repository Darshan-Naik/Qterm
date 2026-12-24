package agy

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"time"

	"qterm/internal/agentcli/core"
)

var agyConversationID = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]*$`)

// TranscriptPath is the file holding a conversation, or "".
func (adapter) TranscriptPath(_, sessionID string) string {
	if !agyConversationID.MatchString(sessionID) {
		return ""
	}
	if path := agyTranscriptPath(sessionID); pathExists(path) {
		return path
	}
	return ""
}

// runAgyClean runs the CLI's own delete; swapped out in tests.
var runAgyClean = func(bin, sessionID string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, "conversations", "clean", "--yes", sessionID)
	cmd.Env = append(os.Environ(), agyDisableUpdate+"=true", "NO_COLOR=1")
	return cmd.Run()
}

// agyBinary is `agy` from PATH, or its installer's copy: an app opened from
// Finder may not have that folder on its PATH.
func (a adapter) agyBinary() (string, bool) {
	if bin, ok := a.Available(); ok {
		return bin, true
	}
	bin := agyInstallPath()
	return bin, pathExists(bin)
}

// DeleteSession erases a conversation through the CLI's own delete. Without
// the CLI (or when it refuses) its folder and prompt log lines go by hand.
func (a adapter) DeleteSession(sessionID string) (bool, error) {
	if !agyConversationID.MatchString(sessionID) {
		return false, fmt.Errorf("invalid session id")
	}
	if bin, ok := a.agyBinary(); ok && runAgyClean(bin, sessionID) == nil {
		return true, nil
	}
	deleted := false
	if dir := filepath.Join(agyBrainDir(), sessionID); isDir(dir) && os.RemoveAll(dir) == nil {
		deleted = true
	}
	if core.DropIndexLines(agyHistoryPath(), sessionID) {
		deleted = true
	}
	return deleted, nil
}
