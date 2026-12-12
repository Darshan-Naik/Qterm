package gemini

import (
	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// Chat over the CLI's ACP server (`gemini --acp`).

func (adapter) Features() core.Features {
	return core.Features{Chat: true, Resume: true}
}

func (adapter) Chat() core.ChatProvider {
	return acp.NewChat(acp.Agent{
		Bin:  "gemini",
		Args: []string{"--acp"},
		// Mode ids are matched against what the agent offers, best first.
		Modes: map[string][]string{
			chat.ModeAsk:         {"default"},
			chat.ModeAcceptEdits: {"autoEdit", "auto_edit", "accept-edits"},
			chat.ModeAuto:        {"autoEdit", "auto_edit", "auto"},
			chat.ModePlan:        {"plan"},
			chat.ModeFullAccess:  {"yolo", "bypassPermissions"},
		},
	})
}
