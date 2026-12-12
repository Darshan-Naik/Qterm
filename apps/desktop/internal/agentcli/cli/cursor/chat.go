package cursor

import (
	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// Chat over the CLI's ACP server (`cursor-agent acp`). It can't load a past
// session, so a resumed chat shows the app's saved timeline.

func (adapter) Features() core.Features {
	return core.Features{Chat: true, Resume: true}
}

func (adapter) Chat() core.ChatProvider {
	return acp.NewChat(acp.Agent{
		Bin:  "cursor-agent",
		Args: []string{"acp"},
		// Agent mode asks before tools run; approvals cover the rest.
		Modes: map[string][]string{
			chat.ModeAsk:         {"agent"},
			chat.ModeAcceptEdits: {"agent"},
			chat.ModeAuto:        {"agent"},
			chat.ModePlan:        {"plan"},
			chat.ModeFullAccess:  {"agent"},
		},
	})
}
