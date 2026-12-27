package grok

import (
	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// Chat over the CLI's ACP server (`grok agent stdio`).

func (adapter) Features() core.Features {
	return core.Features{Chat: true, Resume: true}
}

func (adapter) Chat() core.ChatProvider {
	return acp.NewChat(acp.Agent{
		Bin:  "grok",
		Args: []string{"agent", "stdio"},
		// None reviews calls itself, so in auto the app does.
		Modes: map[string][]string{
			chat.ModeAsk:         {"default", "ask"},
			chat.ModeAcceptEdits: {"accept-edits", "acceptEdits", "auto-edit"},
			chat.ModePlan:        {"plan"},
			chat.ModeFullAccess:  {"full-access", "bypassPermissions", "yolo"},
		},
	})
}
