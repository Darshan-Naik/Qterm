package appext

import (
	"strings"
	"testing"
)

// fakeSessions answers the session calls the host makes; anything else
// panics on the nil interface, which the test would show.
type fakeSessions struct {
	HostCallbacks
	sessions map[string]SessionInfo
	archived []string
	prompted []string
	created  []CreateSessionRequest
}

func (f *fakeSessions) GetSession(id string) (SessionInfo, bool) {
	s, ok := f.sessions[id]
	return s, ok
}
func (f *fakeSessions) ListSessions(string) []SessionInfo {
	out := []SessionInfo{}
	for _, s := range f.sessions {
		out = append(out, s)
	}
	return out
}
func (f *fakeSessions) ArchiveSession(id string) error {
	f.archived = append(f.archived, id)
	return nil
}
func (f *fakeSessions) PromptSession(id, _ string) error {
	f.prompted = append(f.prompted, id)
	return nil
}
func (f *fakeSessions) CreateSession(req CreateSessionRequest) (SessionInfo, error) {
	f.created = append(f.created, req)
	return SessionInfo{ID: "new"}, nil
}

func sessionsHost(t *testing.T) (*Manager, *fakeSessions) {
	t.Helper()
	data := t.TempDir()
	dir := writeExt(t, t.TempDir(), "runner", `{"manifestVersion":1,"id":"runner","name":"Runner","version":"1","capabilities":["workspace:read","sessions:control"]}`)
	persist := &memPersist{records: map[string]Record{
		"runner": {ID: "runner", Enabled: true, Source: Source{Kind: "link", Location: dir}, Granted: []string{"workspace:read", "sessions:control"}},
	}}
	f := &fakeSessions{sessions: map[string]SessionInfo{
		"mine":   {ID: "mine", Name: "Mine", ExtensionID: "runner"},
		"users":  {ID: "users", Name: "Users"},
		"worker": {ID: "worker", Name: "Worker", ReadOnly: true},
		"old":    {ID: "old", Name: "Old", ExtensionID: "runner", Archived: true},
	}}
	m, err := NewManager(data, persist, f)
	if err != nil {
		t.Fatal(err)
	}
	m.loadLocked("runner")
	return m, f
}

func TestExtensionManagesOnlyItsOwnSessions(t *testing.T) {
	m, f := sessionsHost(t)
	if _, err := m.host.CallHost("runner", "sessions.archive", map[string]any{"sessionId": "users"}); err == nil || !strings.Contains(err.Error(), "wasn't started by this extension") {
		t.Fatalf("archived the user's session: %v", err)
	}
	if _, err := m.host.CallHost("runner", "sessions.archive", map[string]any{"sessionId": "mine"}); err != nil {
		t.Fatal(err)
	}
	if _, err := m.host.CallHost("runner", "sessions.archive", map[string]any{"sessionId": "old"}); err != nil {
		t.Fatal(err)
	}
	if len(f.archived) != 1 || f.archived[0] != "mine" {
		t.Fatalf("archived = %v", f.archived)
	}
	if _, err := m.host.CallHost("runner", "sessions.prompt", map[string]any{"sessionId": "worker", "prompt": "hi"}); err == nil {
		t.Fatal("prompted a read-only session")
	}
	if _, err := m.host.CallHost("runner", "sessions.prompt", map[string]any{"sessionId": "users", "prompt": "hi"}); err != nil {
		t.Fatal(err)
	}
	live, _ := m.host.CallHost("runner", "sessions.list", map[string]any{})
	gone, _ := m.host.CallHost("runner", "sessions.list", map[string]any{"archived": true})
	if len(live.([]SessionInfo)) != 3 || len(gone.([]SessionInfo)) != 1 {
		t.Fatalf("live %v archived %v", live, gone)
	}
}

func TestCreateSessionParams(t *testing.T) {
	m, f := sessionsHost(t)
	if _, err := m.host.CallHost("runner", "sessions.create", map[string]any{"agent": "plain"}); err == nil {
		t.Fatal("started the plain shell as an agent")
	}
	if _, err := m.host.CallHost("runner", "sessions.create", map[string]any{"model": "x", "view": "cli"}); err == nil {
		t.Fatal("took a model for a terminal session")
	}
	if _, err := m.host.CallHost("runner", "sessions.create", map[string]any{"permissionMode": "yolo"}); err == nil {
		t.Fatal("took an unknown mode")
	}
	if _, err := m.host.CallHost("runner", "sessions.create", map[string]any{"effort": "high", "background": true}); err != nil {
		t.Fatal(err)
	}
	got := f.created[len(f.created)-1]
	if got.View != "chat" || got.Reveal || !got.Background || got.ExtensionID != "runner" {
		t.Fatalf("request = %+v", got)
	}
}
