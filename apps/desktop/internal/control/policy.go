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
	// InAppRepo is true when the session works in a checkout of this app's own
	// repo, where its doodles are made.
	InAppRepo bool
	// BotID is the caller's own bot (RoleBot) or the bot it works for (RoleWorker).
	BotID string
	// JobID is the worker's job (RoleWorker).
	JobID string
	// OrchestratorID is the caller's orchestrator (RoleLead, RoleMember).
	OrchestratorID string
}

// OnOrchestrator reports whether the caller is an orchestrator's lead or on its team.
func (c Caller) OnOrchestrator() bool { return c.Role == RoleLead || c.Role == RoleMember }

// Tool name prefixes the policy keys on. A tool added later under one of these
// prefixes picks up the right visibility without touching the policy.
const (
	botToolPrefix       = "bot_"
	jobToolPrefix       = "job_"
	teamToolPrefix      = "team_"
	extensionToolPrefix = "ext_"
	doodleToolPrefix    = "doodle_"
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
	if strings.HasPrefix(name, doodleToolPrefix) {
		return c.InAppRepo
	}
	if strings.HasPrefix(name, botToolPrefix) || botOnlyTools[name] {
		return c.Role == RoleBot
	}
	if strings.HasPrefix(name, jobToolPrefix) {
		return c.Role == RoleWorker
	}
	if name == becomeOrchestrator {
		return c.Role == RoleSession && c.InChat
	}
	if isManageTool(name) {
		// A bot puts sessions away with a tool of its own.
		return c.Role == RoleSession || (c.Role == RoleBot && name != archiveSession)
	}
	if delegateTools[name] {
		return !c.OnOrchestrator() && c.Role != RoleBot
	}
	if strings.HasPrefix(name, teamToolPrefix) || teamTools[name] {
		if !c.OnOrchestrator() {
			return false
		}
		return c.Role == RoleLead || !leadOnlyTools[name]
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
