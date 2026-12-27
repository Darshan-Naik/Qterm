package claude

import (
	"encoding/json"
	"errors"
	"os"

	"qterm/internal/agentcli/core"
	"qterm/internal/filecache"
)

// titleTailBytes is how far from a transcript's end its title is looked for.
// The CLI writes it again as the conversation goes on.
const titleTailBytes = 64 * 1024

var claudeTitleCache = filecache.New[string](4000)

// givenTitle is what a conversation was named, by the user or else by the
// agent itself; "" when it goes by its first prompt.
func givenTitle(path string) string {
	title, _, _ := claudeTitleCache.Get(path, func() (string, bool) {
		title, _ := core.LastTranscriptTitle(path, titleTailBytes)
		return title, true
	})
	return title
}

// RenameSession implements core.SessionRenamer, with the record the CLI's own
// `/rename` leaves in the transcript.
func (adapter) RenameSession(cwd, sessionID, name string) error {
	path := transcriptPath(cwd, sessionID)
	if path == "" {
		return errors.New("that conversation has no transcript yet")
	}
	if title, byUser := core.LastTranscriptTitle(path, titleTailBytes); byUser && title == name {
		return nil
	}
	line, err := json.Marshal(map[string]string{
		"type": "custom-title", "customTitle": name, "sessionId": sessionID,
	})
	if err != nil {
		return err
	}
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_APPEND, 0)
	if err != nil {
		return err
	}
	if _, err := f.Write(append(line, '\n')); err != nil {
		_ = f.Close()
		return err
	}
	return f.Close()
}
