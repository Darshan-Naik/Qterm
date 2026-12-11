package control

import "testing"

type stubHost struct{}

func (stubHost) ListProjects() []map[string]any                             { return nil }
func (stubHost) ListSessions(string) []SessionView                          { return nil }
func (stubHost) SpawnSession(string, map[string]any) (SessionView, error)   { return SessionView{}, nil }
func (stubHost) SendPrompt(string, string, string) error                    { return nil }
func (stubHost) InterruptSession(string, string) error                      { return nil }
func (stubHost) CloseSession(string, string) error                          { return nil }
func (stubHost) RenameSession(string, string, string) error                 { return nil }
func (stubHost) NotifyUser(string, string, string, bool) error              { return nil }
func (stubHost) ReadHandoff(string, string) (string, error)                 { return "hi", nil }
func (stubHost) SessionStatus(string) SessionStatus                         { return SessionStatus{} }
func (stubHost) BrowserOpen(string, map[string]any) (any, error)            { return nil, nil }
func (stubHost) BrowserListTabs(string, map[string]any) (any, error)        { return nil, nil }
func (stubHost) BrowserNavigate(string, map[string]any) (any, error)        { return nil, nil }
func (stubHost) BrowserClose(string, map[string]any) (any, error)           { return nil, nil }
func (stubHost) AutomationsList(string, map[string]any) (any, error)        { return nil, nil }
func (stubHost) AutomationsCreate(string, map[string]any) (any, error)      { return nil, nil }
func (stubHost) AutomationsUpdate(string, map[string]any) (any, error)      { return nil, nil }
func (stubHost) AutomationsDelete(string, map[string]any) (any, error)      { return nil, nil }
func (stubHost) AutomationsRunNow(string, map[string]any) (any, error)      { return nil, nil }

func TestRunTool_RequiresCaller(t *testing.T) {
	_, err := RunTool(stubHost{}, "list_projects", "", nil)
	if err == nil {
		t.Fatal("expected error")
	}
}

func TestRunTool_ListAndReadHandoff(t *testing.T) {
	if _, err := RunTool(stubHost{}, "list_projects", "caller", nil); err != nil {
		t.Fatal(err)
	}
	out, err := RunTool(stubHost{}, "read_handoff", "caller", map[string]any{"id": "abc"})
	if err != nil {
		t.Fatal(err)
	}
	m, ok := out.(map[string]any)
	if !ok || m["content"] != "hi" {
		t.Fatalf("got %#v", out)
	}
}

func TestToolsForCaller_IncludesSpawn(t *testing.T) {
	tools := ToolsForCaller("x")
	found := false
	for _, tool := range tools {
		if tool.Name == "spawn_session" {
			found = true
		}
	}
	if !found {
		t.Fatal("spawn_session missing")
	}
}
