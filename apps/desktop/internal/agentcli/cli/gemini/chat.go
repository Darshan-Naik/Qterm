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
		Args: []string{"--acp", "--approval-mode", "default"},
		Env:  map[string]string{"NO_BROWSER": "true"},
		// Mode ids are matched against what the agent offers, best first.
		// None reviews calls itself, so in auto the app does.
		Modes: map[string][]string{
			chat.ModeAsk:         {"default"},
			chat.ModeAcceptEdits: {"autoEdit", "auto_edit", "accept-edits"},
			chat.ModePlan:        {"plan"},
			chat.ModeFullAccess:  {"yolo", "bypassPermissions"},
		},
	})
}
