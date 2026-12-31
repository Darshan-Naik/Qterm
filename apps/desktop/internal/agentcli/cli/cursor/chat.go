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

func (a adapter) Chat() core.ChatProvider {
	return acp.NewChat(acp.Agent{
		Bin:  "cursor-agent",
		Args: []string{"--disable-auto-update", "acp"},
		Find: a.Available,
		// Agent mode asks before tools run; approvals cover the rest.
		Modes: map[string][]string{
			chat.ModeAsk:         {"agent"},
			chat.ModeAcceptEdits: {"agent"},
			chat.ModePlan:        {"plan"},
			chat.ModeFullAccess:  {"agent"},
		},
	})
}
