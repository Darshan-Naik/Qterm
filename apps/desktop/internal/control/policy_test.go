package control

import (
	"strings"
	"testing"
)

// roleHost resolves callers from a fixed table.
type roleHost struct {
	stubHost
	callers  map[string]Caller
	computer bool
	ran      []string
}

func (h *roleHost) Caller(id string) (Caller, bool) {
	c, ok := h.callers[id]
	return c, ok
}

func (h *roleHost) ComputerUseEnabled() bool { return h.computer }

func (h *roleHost) SendPrompt(caller, sid, prompt string) error {
	h.ran = append(h.ran, "send_prompt")
	return nil
}

func newRoleHost() *roleHost {
	return &roleHost{callers: map[string]Caller{
		"user":     {SessionID: "user", ProjectID: "p1", Role: RoleSession, InChat: true},
		"user-cli": {SessionID: "user-cli", ProjectID: "p1", Role: RoleSession, InChat: false},
		"bot":      {SessionID: "bot", ProjectID: "home", Role: RoleBot, InChat: true, BotID: "b1"},
		"worker":   {SessionID: "worker", ProjectID: "p1", Role: RoleWorker, InChat: true, BotID: "b1", JobID: "j1"},
		"lead":     {SessionID: "lead", ProjectID: "p1", Role: RoleLead, InChat: true, OrchestratorID: "t1"},
		"here":     {SessionID: "here", ProjectID: "p2", Role: RoleSession, InAppRepo: true},
		"member":   {SessionID: "member", ProjectID: "p1", Role: RoleMember, InChat: true, OrchestratorID: "t1"},
	}}
}

func names(tools []Tool) map[string]bool {
	out := map[string]bool{}
	for _, t := range tools {
		out[t.Name] = true
	}
	return out
}

func TestVisible_ByRole(t *testing.T) {
	h := newRoleHost()
	cases := []struct {
		caller string
		tool   string
		want   bool
	}{
		// Doodles are made in the app's own repo and mean nothing elsewhere.
		{"here", "doodle_preview", true},
		{"user", "doodle_preview", false},
		// Bot tools only for bots.
		{"user", "bot_dispatch", false},
		{"user", "bot_follow_session", false},
		{"worker", "bot_follow_session", false},
		{"bot", "bot_follow_session", true},
		{"bot", "bot_start_session", true},
		// Bots can access general session, terminal, project, and extension tools,
		// while team-only tools stay scoped to team members.
		{"bot", "write_terminal", true},
		{"bot", "create_terminal", true},
		{"bot", "close_session", true},
		{"bot", "remove_project", true},
		{"bot", "move_session", true},
		{"bot", "team_roster", false},
		{"bot", "list_bots", true},
		{"bot", "app_extension_install", true},
		{"bot", "spawn_session", true},
		{"bot", "send_prompt", true},
		{"bot", "browser_open", true},
		{"bot", "get_terminal_id", true},
		// Orchestrator tools only on a team; lead-only ones only for the lead.
		{"user", "team_roster", false},
		{"user", "send_orchestrator_prompt", false},
		{"member", "team_roster", true},
		{"member", "team_message", true},
		{"member", "team_report", true},
		{"member", "team_hire", true},
		{"member", "team_dismiss", true},
		{"member", "team_interrupt", true},
		{"member", "team_update_plan", false},
		{"member", "send_orchestrator_prompt", false},
		{"lead", "team_hire", true},
		{"lead", "team_dismiss", true},
		{"lead", "team_interrupt", true},
		{"lead", "team_update_plan", true},
		{"lead", "team_report", true},
		{"lead", "send_orchestrator_prompt", true},
		// Job tools only for workers.
		{"user", "job_report", false},
		{"lead", "job_ask", false},
		{"worker", "job_report", true},
		{"worker", "job_ask", true},
		// Extensions are available to any session including team members.
		{"member", "app_extension_install", true},
		{"lead", "ext_demo_tool", true},
		{"user", "app_extension_install", true},
		{"user", "ext_demo_tool", true},
		// A team hands work out by hiring, and a bot has jobs for it.
		{"user", "delegate_task", true},
		{"user-cli", "delegate_task", true},
		{"worker", "reassign_task", true},
		{"bot", "delegate_task", false},
		{"lead", "delegate_task", false},
		{"member", "reassign_task", false},
		{"lead", "list_agents", true},
		{"member", "team_reassign", true},
		{"user", "team_reassign", false},
		// Only a chat of the user's own can become a lead.
		{"user", "become_orchestrator", true},
		{"user-cli", "become_orchestrator", false},
		{"worker", "become_orchestrator", false},
		{"bot", "become_orchestrator", false},
		{"lead", "become_orchestrator", false},
		{"bot", "list_agents", true},
		// Ordinary tools.
		{"user", "write_terminal", true},
		{"user", "move_session", true},
		{"user", "list_bots", true},
		{"user", "ask_bot", true},
		{"user", "create_bot", true},
		{"user", "update_bot", true},
		{"user", "update_plan", true},
		{"user", "wrap_up", true},
		{"user-cli", "update_plan", false},
		{"user-cli", "wrap_up", false},
		{"bot", "update_plan", true},
		{"bot", "wrap_up", true},
		{"bot", "create_bot", true},
		{"bot", "update_bot", true},
		{"bot", "ask_bot", true},
		{"bot", "browser_click", true},
		{"bot", "browser_type", true},
		{"bot", "browser_press_key", true},
		{"bot", "bot_jobs", true},
		{"bot", "bot_message_job", true},
		{"bot", "bot_save_note", true},
		{"bot", "bot_express", true},
		{"bot", "bot_answer_session", true},
		{"worker", "spawn_session", true},
	}
	for _, tc := range cases {
		c := h.callers[tc.caller]
		if got := Visible(c, tc.tool, ToolOpts{}); got != tc.want {
			t.Errorf("Visible(%s, %s) = %v, want %v", tc.caller, tc.tool, got, tc.want)
		}
	}
}

func TestVisible_ComputerNeedsOptIn(t *testing.T) {
	for _, role := range []Role{RoleSession, RoleBot, RoleWorker, RoleLead, RoleMember} {
		c := Caller{SessionID: "x", Role: role, OrchestratorID: "t"}
		if Visible(c, "computer_click", ToolOpts{}) {
			t.Fatalf("%s sees computer tools while off", role)
		}
		if !Visible(c, "computer_click", ToolOpts{ComputerUse: true}) {
			t.Fatalf("%s misses computer tools while on", role)
		}
	}
}

func TestToolsForCaller_ByRole(t *testing.T) {
	h := newRoleHost()
	bot := names(ToolsForCaller(h.callers["bot"], ToolOpts{}))
	for name := range bot {
		if strings.HasPrefix(name, "team_") {
			t.Fatalf("bot sees %s", name)
		}
	}
	if !bot["bot_dispatch"] || !bot["browser_snapshot"] || !bot["close_session"] {
		t.Fatal("bot misses expected tools")
	}
	user := names(ToolsForCaller(h.callers["user"], ToolOpts{}))
	for name := range user {
		if strings.HasPrefix(name, "bot_") || strings.HasPrefix(name, "team_") {
			t.Fatalf("user session sees %s", name)
		}
	}
	member := names(ToolsForCaller(h.callers["member"], ToolOpts{}))
	if !member["team_message"] || member["team_finish"] || !member["app_extension_list"] {
		t.Fatalf("member list wrong: %v", member)
	}
}

func TestRunTool_RefusesHiddenTools(t *testing.T) {
	h := newRoleHost()
	if _, err := RunTool(h, "bot_follow_session", "user", map[string]any{"sessionId": "s"}); err == nil ||
		!strings.Contains(err.Error(), "not available") {
		t.Fatalf("user ran a bot tool: %v", err)
	}
	if _, err := RunTool(h, "team_finish", "member", nil); err == nil {
		t.Fatal("member ran a lead-only tool")
	}
	if _, err := RunTool(h, "team_roster", "bot", nil); err == nil {
		t.Fatal("bot ran a team tool")
	}
	if _, err := RunTool(h, "computer_click", "user", nil); err == nil ||
		!strings.Contains(err.Error(), "Computer use is off") {
		t.Fatalf("computer tool ran while off: %v", err)
	}
	if _, err := RunTool(h, "list_projects", "stranger", nil); err == nil ||
		!strings.Contains(err.Error(), "not known") {
		t.Fatalf("unknown caller ran a tool: %v", err)
	}
	if _, err := RunTool(h, "send_prompt", "bot", map[string]any{"sessionId": "s", "prompt": "hi"}); err != nil {
		t.Fatalf("bot send_prompt: %v", err)
	}
	if len(h.ran) != 1 || h.ran[0] != "send_prompt" {
		t.Fatalf("ran %v", h.ran)
	}
}

func TestAllowedNames(t *testing.T) {
	h := newRoleHost()
	got := AllowedNames(h.callers["bot"], []string{"get_terminal_id", "write_terminal", "list_projects", "team_roster"}, ToolOpts{})
	if len(got) != 3 || got[0] != "get_terminal_id" || got[1] != "write_terminal" || got[2] != "list_projects" {
		t.Fatalf("got %v", got)
	}
}
