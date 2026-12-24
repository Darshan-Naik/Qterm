package sessionhandoff

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// Pending is a hand-off waiting for the first message to a chat's new agent.
type Pending struct {
	FromAgent string `json:"fromAgent"`
	Brief     string `json:"brief"`
}

// PendingStore keeps each chat's waiting hand-off on disk, so one that
// hasn't been sent yet (with what the user wrote into it) survives a
// restart.
type PendingStore struct {
	mu  sync.Mutex
	dir string
	mem map[string]*Pending // nil entry: looked for, none there
}

// NewPendingStore keeps hand-offs under dataDir; with none they are only
// held in memory.
func NewPendingStore(dataDir string) *PendingStore {
	s := &PendingStore{mem: map[string]*Pending{}}
	if dataDir != "" {
		s.dir = filepath.Join(dataDir, "chat-handoffs")
	}
	return s
}

func (s *PendingStore) path(sessionID string) string {
	if s.dir == "" || sessionID == "" || strings.ContainsAny(sessionID, `/\`) {
		return ""
	}
	return filepath.Join(s.dir, sessionID+".json")
}

// Get is the session's waiting hand-off, if there is one.
func (s *PendingStore) Get(sessionID string) (Pending, bool) {
	if s == nil {
		return Pending{}, false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	p, known := s.mem[sessionID]
	if !known {
		if path := s.path(sessionID); path != "" {
			if raw, err := os.ReadFile(path); err == nil {
				var read Pending
				if json.Unmarshal(raw, &read) == nil && read.Brief != "" {
					p = &read
				}
			}
		}
		s.mem[sessionID] = p
	}
	if p == nil {
		return Pending{}, false
	}
	return *p, true
}

// Set leaves a hand-off waiting for the session's next message.
func (s *PendingStore) Set(sessionID string, p Pending) error {
	if s == nil {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.mem[sessionID] = &p
	path := s.path(sessionID)
	if path == "" {
		return nil
	}
	raw, err := json.Marshal(p)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(s.dir, 0o700); err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// Clear drops the session's waiting hand-off: it went out, or the session
// is gone.
func (s *PendingStore) Clear(sessionID string) {
	if s == nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.mem[sessionID] = nil
	if path := s.path(sessionID); path != "" {
		_ = os.Remove(path)
	}
}
