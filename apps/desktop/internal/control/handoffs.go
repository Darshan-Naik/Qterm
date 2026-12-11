package control

import (
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

const (
	handoffExt       = ".md"
	keptPerSession   = 8
	unreadKept       = 7 * 24 * time.Hour
)

type handoff struct {
	ID      string
	Content string
}

// HandoffStore keeps short-lived hand-off blobs agents fetch with read_handoff.
type HandoffStore struct {
	mu   sync.Mutex
	dir  string
	read map[string][]handoff
}

// NewHandoffStore stores files under dataDir/handoffs.
func NewHandoffStore(dataDir string) *HandoffStore {
	return &HandoffStore{
		dir:  filepath.Join(dataDir, "handoffs"),
		read: make(map[string][]handoff),
	}
}

// Create writes a hand-off for sessionID and returns its id.
func (s *HandoffStore) Create(sessionID, content string) (string, error) {
	sessionID = strings.TrimSpace(sessionID)
	content = strings.TrimSpace(content)
	if sessionID == "" || content == "" {
		return "", Fail("A hand-off needs a session and some content.")
	}
	if err := os.MkdirAll(s.dir, 0o700); err != nil {
		return "", err
	}
	s.sweepUnread()
	id := uuid.NewString()
	if len(id) > 8 {
		id = id[:8]
	}
	path := filepath.Join(s.dir, sessionID+"."+id+handoffExt)
	if err := os.WriteFile(path, []byte(content+"\n"), 0o600); err != nil {
		return "", err
	}
	return id, nil
}

// Read loads a hand-off (from disk once, then memory) for the session.
func (s *HandoffStore) Read(sessionID, id string) (string, error) {
	sessionID = strings.TrimSpace(sessionID)
	id = strings.TrimSpace(id)
	if sessionID == "" || id == "" {
		return "", Fail("Need a session and a hand-off id.")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, h := range s.read[sessionID] {
		if h.ID == id {
			return h.Content, nil
		}
	}
	path := filepath.Join(s.dir, sessionID+"."+id+handoffExt)
	raw, err := os.ReadFile(path)
	if err != nil {
		return "", Fail("That hand-off is gone or was already read.")
	}
	_ = os.Remove(path)
	content := strings.TrimSpace(string(raw))
	kept := append(s.read[sessionID], handoff{ID: id, Content: content})
	if len(kept) > keptPerSession {
		kept = kept[len(kept)-keptPerSession:]
	}
	s.read[sessionID] = kept
	return content, nil
}

func (s *HandoffStore) sweepUnread() {
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return
	}
	cutoff := time.Now().Add(-unreadKept)
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), handoffExt) {
			continue
		}
		info, err := e.Info()
		if err != nil || info.ModTime().After(cutoff) {
			continue
		}
		_ = os.Remove(filepath.Join(s.dir, e.Name()))
	}
}
