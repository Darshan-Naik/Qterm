package control

import "strings"

// Role is what the calling session is to the app. It decides which tools the
// session is shown and may run.
type Role string

const (
	// RoleSession is an ordinary session of the user's own.
	RoleSession Role = "session"
	// RoleBot is a bot's own conversation.
	RoleBot Role = "bot"
	// RoleWorker is a session doing a job for a bot.
	RoleWorker Role = "worker"
	// RoleLead is the lead of a team: who the user works through.
	RoleLead Role = "lead"
	// RoleMember is a team member other than the lead.
	RoleMember Role = "member"
)

// Caller is the resolved identity behind a control request. The session id
// comes from the agent's environment (stamped by the app), never from the
// model, so everything here is read from app state.
type Caller struct {
	SessionID string
	ProjectID string
	Role      Role
	// InChat is true when the session renders in the chat view (not a CLI pane).
	InChat bool
	// BotID is the caller's own bot (RoleBot) or the bot it works for (RoleWorker).
	BotID string
	// JobID is the worker's job (RoleWorker).
	JobID string
	// OrchestratorID is the caller's orchestrator (RoleLead, RoleMember).
	OrchestratorID string
}

// OnOrchestrator reports whether the caller is the lead or a member of a team.
func (c Caller) OnOrchestrator() bool { return c.Role == RoleLead || c.Role == RoleMember }

// Tool name prefixes the policy keys on. A tool added later under one of these
// prefixes picks up the right visibility without touching the policy.
const (
	botToolPrefix          = "bot_"
	jobToolPrefix          = "job_"
	teamToolPrefix         = "team_"
	browserToolPrefix      = "browser_"
	appExtensionToolPrefix = "app_extension_"
	extensionToolPrefix    = "ext_"
)

// botOnlyTools are bot tools without the bot_ prefix.
var botOnlyTools = map[string]bool{
	"list_bot_jobs":  true,
	"attach_bot_job": true,
	"update_bot_job": true,
}

// teamTools are team tools without the team_ prefix: only for a session on a team.
var teamTools = map[string]bool{
	"set_orchestrator_member_state": true,
	"send_orchestrator_prompt":      true,
}

// leadOnlyTools steer the whole orchestrator; members don't see them. Any member
// may hire, interrupt and release its own hires.
var leadOnlyTools = map[string]bool{
	"team_finish":                   true,
	"team_update_plan":              true,
	"set_orchestrator_member_state": true,
	"send_orchestrator_prompt":      true,
}

// chatOnlyTools draw structured cards in the chat view; terminal panes do not
// show them.
var chatOnlyTools = map[string]bool{
	"update_plan": true,
	"wrap_up":     true,
}

// botOwnTools is what a bot may use besides its bot_ tools, the browser and the
// computer: hand work out, watch it, and look around. It has no way to type
// into a terminal or steer a session it doesn't follow.
var botOwnTools = map[string]bool{
	"get_terminal_id":     true,
	"list_projects":       true,
	"list_sessions":       true,
	"get_session_status":  true,
	"wait_session":        true,
	"list_followed":       true,
	"read_session_output": true,
	"read_handoff":        true,
	"list_worktrees":      true,
	"suggest_worktree":    true,
	"create_worktree":     true,
	"remove_worktree":     true,
	"find_past_sessions":  true,
	"spawn_session":       true,
	"send_prompt":         true,
	"interrupt_session":   true,
	"notify_user":         true,
	"update_plan":         true,
	"wrap_up":             true,
	"automations_list":    true,
	"automations_create":  true,
	"automations_update":  true,
	"automations_delete":  true,
	"automations_run_now": true,
	"automations_cancel":  true,
}

// Visible reports whether caller may see and run the tool called name. It
// covers the app's own tools, the stdio bridge's tools, and extension tools
// alike, so hidden and refused always agree.
func Visible(c Caller, name string, opts ToolOpts) bool {
	if isComputerTool(name) {
		return opts.ComputerUse
	}
	if chatOnlyTools[name] {
		return c.InChat
	}
	if c.Role == RoleBot {
		return strings.HasPrefix(name, botToolPrefix) ||
			strings.HasPrefix(name, browserToolPrefix) ||
			botOnlyTools[name] ||
			botOwnTools[name]
	}
	if strings.HasPrefix(name, botToolPrefix) || botOnlyTools[name] {
		return false
	}
	if strings.HasPrefix(name, jobToolPrefix) {
		return c.Role == RoleWorker
	}
	if strings.HasPrefix(name, teamToolPrefix) || teamTools[name] {
		if !c.OnOrchestrator() {
			return false
		}
		return c.Role == RoleLead || !leadOnlyTools[name]
	}
	// Building extensions, and an extension's own tools, are work for a session
	// in a codebase, not for a team member mid-brief.
	if strings.HasPrefix(name, appExtensionToolPrefix) || strings.HasPrefix(name, extensionToolPrefix) {
		return !c.OnOrchestrator()
	}
	return true
}

// AllowedNames filters names down to the ones caller may use.
func AllowedNames(c Caller, names []string, opts ToolOpts) []string {
	out := make([]string, 0, len(names))
	for _, n := range names {
		if Visible(c, n, opts) {
			out = append(out, n)
		}
	}
	return out
}
