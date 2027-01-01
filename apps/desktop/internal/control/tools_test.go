package control

import (
	"strings"
	"testing"
)

type stubHost struct{}

// Caller treats every non-empty id as an ordinary session.
func (stubHost) Caller(id string) (Caller, bool) {
	if id == "" {
		return Caller{}, false
	}
	return Caller{SessionID: id, Role: RoleSession, InChat: true}, true
}
func (stubHost) ListAgents(string, map[string]any) (any, error) {
	return []any{}, nil
}
func (stubHost) BecomeOrchestrator(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) DelegateTask(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) ReassignTask(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) AddProject(string, map[string]any) (any, error)     { return "add_project", nil }
func (stubHost) UpdateProject(string, map[string]any) (any, error)  { return "update_project", nil }
func (stubHost) RemoveProject(string, map[string]any) (any, error)  { return "remove_project", nil }
func (stubHost) ArchiveSession(string, map[string]any) (any, error) { return "archive_session", nil }
func (stubHost) PinSession(string, map[string]any) (any, error)     { return "pin_session", nil }
func (stubHost) ManageOrchestrator(string, map[string]any) (any, error) {
	return "manage_orchestrator", nil
}
func (stubHost) ReadSettings(string, map[string]any) (any, error)   { return "read_settings", nil }
func (stubHost) UpdateSettings(string, map[string]any) (any, error) { return "update_settings", nil }
func (stubHost) ListSharedMCP(string, map[string]any) (any, error)  { return "list_shared_mcp", nil }
func (stubHost) UpdateSharedMCP(string, map[string]any) (any, error) {
	return "update_shared_mcp", nil
}

func (stubHost) SwitchToWorktree(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) MoveSession(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) ReadTerminalOutput(string, map[string]any) (any, error) {
	return map[string]any{"output": ""}, nil
}
func (stubHost) InterruptTerminal(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) ListTerminals(string, map[string]any) (any, error)  { return []any{}, nil }
func (stubHost) CreateTerminal(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) WriteTerminal(string, map[string]any) (any, error)  { return nil, nil }
func (stubHost) RenameTerminal(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) CloseTerminal(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}

func (stubHost) ListProjects(string) []ProjectView                        { return nil }
func (stubHost) ListSessions(string, string) ([]SessionView, error)       { return nil, nil }
func (stubHost) SpawnSession(string, map[string]any) (SessionView, error) { return SessionView{}, nil }
func (stubHost) SendPrompt(string, string, string) error                  { return nil }
func (stubHost) InterruptSession(string, string) error                    { return nil }
func (stubHost) CloseSession(string, string) error                        { return nil }
func (stubHost) RenameSession(string, string, string) error               { return nil }
func (stubHost) NotifyUser(string, string, string, bool) (Delivery, error) {
	return Delivery{OK: true}, nil
}
func (stubHost) ReadHandoff(string, string) (string, error)          { return "hi", nil }
func (stubHost) SessionStatus(string) SessionStatus                  { return SessionStatus{} }
func (stubHost) BrowserOpen(string, map[string]any) (any, error)     { return nil, nil }
func (stubHost) BrowserListTabs(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) BrowserNavigate(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) BrowserClose(string, map[string]any) (any, error)    { return nil, nil }
func (stubHost) BrowserSnapshot(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) BrowserAct(string, map[string]any) (any, error)      { return nil, nil }
func (stubHost) BrowserAnnotate(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) SchedulesList(string, map[string]any) (any, error)   { return nil, nil }
func (stubHost) SchedulesCreate(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) SchedulesUpdate(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) SchedulesDelete(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) SchedulesRunNow(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) SchedulesCancel(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) GetSessionStatus(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) FollowSession(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) UnfollowSession(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) ListFollowed(string, map[string]any) (any, error) { return []any{}, nil }
func (stubHost) WaitSession(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) ReadSessionOutput(string, map[string]any) (any, error) {
	return map[string]any{"text": ""}, nil
}
func (stubHost) ListWorktrees(string, map[string]any) (any, error)   { return map[string]any{}, nil }
func (stubHost) SuggestWorktree(string, map[string]any) (any, error) { return map[string]any{}, nil }
func (stubHost) CreateWorktree(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) RemoveWorktree(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) ListBots(string, map[string]any) (any, error)        { return []any{}, nil }
func (stubHost) BotStartSession(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) BotSetAccess(string, map[string]any) (any, error)    { return nil, nil }
func (stubHost) BotEndSessions(string, map[string]any) (any, error)  { return nil, nil }
func (stubHost) UpdateBotJob(string, map[string]any) (any, error)    { return nil, nil }
func (stubHost) BotFollowSession(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) ListOrchestrators(string, map[string]any) (any, error) { return []any{}, nil }
func (stubHost) GetOrchestrator(string, map[string]any) (any, error)   { return map[string]any{}, nil }
func (stubHost) SetOrchestratorMemberState(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) SendOrchestratorPrompt(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) FindPastSessions(string, map[string]any) (any, error) { return []any{}, nil }
func (stubHost) ReopenSession(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) DoodlePreview(string, map[string]any) (any, error) { return "", nil }
func (stubHost) ReadProblems(string, map[string]any) (any, error) {
	return map[string]any{"files": []any{}}, nil
}
func (stubHost) BotDispatch(string, map[string]any) (any, error) { return map[string]any{}, nil }
func (stubHost) BotJobs(string, map[string]any) (any, error)     { return map[string]any{}, nil }
func (stubHost) BotMessageJob(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) BotArchiveJobs(string, map[string]any) (any, error) { return map[string]any{}, nil }
func (stubHost) BotRestoreJob(string, map[string]any) (any, error)  { return map[string]any{}, nil }
func (stubHost) BotSessions(string, map[string]any) (any, error)    { return map[string]any{}, nil }
func (stubHost) BotRoster(string, map[string]any) (any, error)      { return map[string]any{}, nil }
func (stubHost) BotTell(string, map[string]any) (any, error) {
	return map[string]any{"sentTo": []any{}}, nil
}
func (stubHost) BotRemember(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) BotReadMemory(string, map[string]any) (any, error) {
	return map[string]any{"memory": ""}, nil
}
func (stubHost) BotWriteMemory(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) BotSaveNote(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) BotDeleteNote(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) BotExpress(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) BotAnswerSession(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) BotCancelJob(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) BotUnfollowSession(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) AskBot(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) CreateBot(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) UpdateBot(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) UpdatePlan(string, map[string]any) (any, error) {
	return "Plan shown (1 step).", nil
}
func (stubHost) WrapUp(string, map[string]any) (any, error) {
	return "Shown in the next-step box.", nil
}
func (stubHost) JobReport(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) JobAsk(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) TeamRoster(string, map[string]any) (any, error) { return map[string]any{}, nil }
func (stubHost) TeamMessage(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) TeamReport(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) TeamInterrupt(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) TeamDismiss(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) TeamUpdatePlan(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) TeamRequestGate(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) TeamFinish(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) TeamReassign(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) TeamHire(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) AppExtensionGuide(string, map[string]any) (any, error) {
	return map[string]any{"guide": ""}, nil
}
func (stubHost) AppExtensionList(string, map[string]any) (any, error) { return []any{}, nil }
func (stubHost) AppExtensionValidate(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) AppExtensionInstall(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) AppExtensionReload(string, map[string]any) (any, error) {
	return map[string]any{"ok": true}, nil
}
func (stubHost) ListExtensionAgentTools() []Tool { return nil }
func (stubHost) RunExtensionAgentTool(string, string, map[string]any) (any, error) {
	return nil, Fail("no extension tools")
}
func (stubHost) AppExtensionLogs(string, map[string]any) (any, error) {
	return map[string]any{"logs": []any{}}, nil
}
func (stubHost) ListMcpStatus(string, map[string]any) (any, error) {
	return map[string]any{"supported": false}, nil
}
func (stubHost) ChatMcpServers(string, map[string]any) (any, error) { return nil, nil }
func (stubHost) ReconnectMcp(string, map[string]any) (any, error) {
	return map[string]any{"ok": false}, nil
}
func (stubHost) ComputerUseEnabled() bool { return false }
func (stubHost) ComputerCall(string, string, map[string]any) (map[string]any, error) {
	return map[string]any{"ok": true}, nil
}

type computerHost struct{ stubHost }

func (computerHost) ComputerUseEnabled() bool { return true }
func (computerHost) ComputerCall(_ string, method string, params map[string]any) (map[string]any, error) {
	return map[string]any{"method": method, "params": params}, nil
}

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

func TestToolsForCaller_IncludesExpand(t *testing.T) {
	// Every tool exists for some role; check the union.
	tools := ToolsForCaller(Caller{SessionID: "x", Role: RoleSession}, ToolOpts{})
	tools = append(tools, ToolsForCaller(Caller{SessionID: "b", Role: RoleBot}, ToolOpts{})...)
	tools = append(tools, ToolsForCaller(Caller{SessionID: "w", Role: RoleWorker, BotID: "b", JobID: "j"}, ToolOpts{})...)
	tools = append(tools, ToolsForCaller(Caller{SessionID: "l", Role: RoleLead, OrchestratorID: "t"}, ToolOpts{})...)
	need := []string{
		"spawn_session",
		"follow_session",
		"list_followed",
		"wait_session",
		"list_worktrees",
		"create_worktree",
		"list_bots",
		"ask_bot",
		"bot_archive_jobs",
		"bot_restore_job",
		"bot_follow_session",
		"bot_start_session", "bot_set_access", "bot_end_sessions",
		"update_bot_job",
		"list_orchestrators",
		"send_orchestrator_prompt",
		"browser_snapshot",
		"browser_act",
		"browser_annotate",
		"find_past_sessions",
		"reopen_session",
		"read_problems",
		"bot_dispatch",
		"bot_jobs",
		"bot_message_job",
		"bot_sessions",
		"bot_roster",
		"bot_tell",
		"bot_remember",
		"bot_read_memory",
		"bot_write_memory",
		"bot_save_note",
		"bot_delete_note",
		"bot_express",
		"bot_answer_session",
		"bot_cancel_job",
		"bot_unfollow_session",
		"job_report",
		"job_ask",
		"team_roster",
		"team_message",
		"team_report",
		"team_interrupt",
		"team_dismiss",
		"team_update_plan",
		"team_request_gate",
		"team_finish",
		"team_hire",
		"team_reassign",
		"app_extension_list",
		"list_mcp_status",
		"chat_mcp_servers",
		"reconnect_mcp",
		"read_terminal_output",
		"interrupt_terminal",
		"close_terminal",
		"move_session",
	}
	have := map[string]bool{}
	for _, tool := range tools {
		have[tool.Name] = true
	}
	for _, name := range need {
		if !have[name] {
			t.Fatalf("%s missing", name)
		}
	}
}

func TestRunTool_FollowDispatch(t *testing.T) {
	if _, err := RunTool(stubHost{}, "follow_session", "caller", map[string]any{"sessionId": "s1"}); err != nil {
		t.Fatal(err)
	}
	if _, err := RunTool(stubHost{}, "list_worktrees", "caller", nil); err != nil {
		t.Fatal(err)
	}
	if _, err := RunTool(stubHost{}, "list_bots", "caller", nil); err != nil {
		t.Fatal(err)
	}
	if _, err := RunTool(stubHost{}, "list_orchestrators", "caller", nil); err != nil {
		t.Fatal(err)
	}
}

func TestToolsForCaller_ComputerUseGated(t *testing.T) {
	off := ToolsForCaller(Caller{SessionID: "x", Role: RoleSession}, ToolOpts{})
	for _, tool := range off {
		if strings.HasPrefix(tool.Name, "computer_") {
			t.Fatalf("computer tools should be hidden when off: %s", tool.Name)
		}
	}
	on := ToolsForCaller(Caller{SessionID: "x", Role: RoleSession}, ToolOpts{ComputerUse: true})
	need := []string{
		"computer_list_apps", "computer_get_state", "computer_click",
		"computer_type", "computer_key", "computer_wait",
	}
	have := map[string]bool{}
	for _, tool := range on {
		have[tool.Name] = true
	}
	for _, name := range need {
		if !have[name] {
			t.Fatalf("%s missing", name)
		}
	}
}

func TestRunTool_ComputerDispatch(t *testing.T) {
	_, err := RunTool(stubHost{}, "computer_list_apps", "caller", nil)
	if err == nil {
		t.Fatal("expected off error")
	}
	out, err := RunTool(computerHost{}, "computer_list_apps", "caller", nil)
	if err != nil {
		t.Fatal(err)
	}
	m, ok := out.(map[string]any)
	if !ok || m["method"] != "list_apps" {
		t.Fatalf("got %#v", out)
	}
}

func TestFollowRegistry(t *testing.T) {
	r := NewFollowRegistry()
	r.Follow("a", "s2")
	r.Follow("a", "s1")
	r.Follow("a", "s1")
	list := r.List("a")
	if len(list) != 2 || list[0] != "s1" || list[1] != "s2" {
		t.Fatalf("list %#v", list)
	}
	r.Unfollow("a", "s1")
	if r.Following("a", "s1") || !r.Following("a", "s2") {
		t.Fatal("unfollow failed")
	}
}
