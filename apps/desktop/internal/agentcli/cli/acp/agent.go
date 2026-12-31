package acp

import (
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// Agent configures one CLI that speaks the Agent Client Protocol.
// Nothing here names a specific product; callers fill bin/args/modes.
type Agent struct {
	Bin  string
	Args []string
	Env  map[string]string
	// EnvFor is more of it, that depends on the folder it is started in.
	EnvFor func(cwd string) map[string]string
	// FallbackPath is used when Bin is not on PATH.
	FallbackPath func() string
	// Find is set for an agent that is looked for some other way, instead of
	// by Bin and FallbackPath.
	Find func() (path string, ok bool)
	// Modes maps app permission modes to the agent's own mode ids (best first).
	// Auto lists only a mode that reviews calls itself: without one the app
	// does (see autoReview).
	Modes map[string][]string
	// UnsupportedVersion returns why a version will not work, or "".
	UnsupportedVersion func(version string) string
	// InstructionsMeta builds session/new _meta for standing instructions.
	// Nil or returning nil sends instructions with the first user message.
	InstructionsMeta func(capabilities map[string]any, instructions string) map[string]any
	// IsQuestion reports whether a permission toolCallId is really a user question.
	IsQuestion func(toolCallID string) bool
	// AutoApprove lets a call through in `auto` mode, where the agent has no
	// native one, ahead of the app's own review (see autoReview).
	AutoApprove func(toolCall map[string]any) bool
	// HarmlessFields are what it sends with a command that changes nothing about
	// what the command runs (see chat.Approval).
	HarmlessFields []string
	// Subagents finds the sub-agents the agent runs as conversations of their
	// own without saying so over the protocol. Nil when it has none to follow.
	Subagents Subagents
	// Steers means a mid-turn prompt joins the turn in progress.
	Steers bool
	// EffortsPerModel: its models each have effort levels of their own, though
	// it says only those of the one in force. It is asked for each (see
	// learnEfforts).
	EffortsPerModel bool
	// HiddenCommands are slash commands not offered in the chat view.
	HiddenCommands []string
}

const (
	protocolVersion = 1
	authRequired    = -32000
	stallMS         = 15 * 60 * 1000
	stallCheckMS    = 30 * 1000
	historyTimeout  = 20 * 1000
)

// ErrNotInstalled is returned when the agent binary is missing.
const ErrNotInstalled = "The agent’s command-line tool isn’t installed or isn’t on your PATH."

// ErrSignIn is returned when the agent needs authentication.
const ErrSignIn = "Sign in to the agent to continue."

// NewChat builds a ChatProvider for the given agent.
func NewChat(agent Agent) core.ChatProvider {
	if agent.Modes == nil {
		agent.Modes = map[string][]string{
			chat.ModeAsk:         {"ask", "default"},
			chat.ModeAcceptEdits: {"accept-edits", "acceptEdits"},
			chat.ModePlan:        {"plan"},
			chat.ModeFullAccess:  {"full-access", "bypassPermissions"},
		}
	}
	return &provider{agent: agent}
}

type provider struct {
	agent Agent
}

func (p *provider) resolveBin() (string, bool) {
	if p.agent.Find != nil {
		return p.agent.Find()
	}
	if path, ok := core.LookPath([]string{p.agent.Bin}); ok {
		return path, true
	}
	if p.agent.FallbackPath != nil {
		if path := strings.TrimSpace(p.agent.FallbackPath()); path != "" {
			return path, true
		}
	}
	return "", false
}
