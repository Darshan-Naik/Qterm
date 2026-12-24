package claude

import (
	"errors"
	"os"
	"path/filepath"
)

// RelocateSession moves a session's transcript into the projects folder of
// another cwd. The CLI resumes a session from anywhere, but keeps writing to
// where the transcript already is: without this, a session that changed place
// would leave its conversation filed under the old one, where nothing that
// looks a project's conversations up would find it.
func (adapter) RelocateSession(fromCwd, toCwd, sessionID string) error {
	source := transcriptPath(fromCwd, sessionID)
	if source == "" {
		return errors.New("that conversation has no transcript to move")
	}
	from := filepath.Dir(source)
	to := filepath.Join(projectsDir(), encodeProjectPath(resolvedPath(toCwd)))
	if from == to {
		return nil
	}
	if err := os.MkdirAll(to, 0o755); err != nil {
		return err
	}
	if err := os.Rename(source, filepath.Join(to, sessionID+".jsonl")); err != nil {
		return err
	}
	// Sub-agent transcripts and long tool results sit in a folder beside it.
	// Best effort: the conversation itself has moved.
	_ = os.Rename(filepath.Join(from, sessionID), filepath.Join(to, sessionID))
	return nil
}
