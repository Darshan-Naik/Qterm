package main

import (
	"qterm/internal/agentcli"
)

// A session's name in the app and the title its agent keeps for the
// conversation. The agent's own titles come in through its hooks and chat
// connection (see session_rename.go); this is the way back.

// shareSessionName gives the agent the name the user chose, so the
// conversation goes by it in the agent's own list and in the history here.
// Names the app came up with stay out of it: the agent's own title is better.
// Asked again as turns end, since a conversation can be named before the agent
// has any record of it.
func (a *App) shareSessionName(sessionID string) {
	meta, ok := a.sessionMeta(sessionID)
	if !ok || !meta.NameLocked || meta.AgentSessionID == "" {
		return
	}
	adapterID, name := sessionAdapterID(meta.AgentCLI, meta.AdapterID), collapseTitleWhitespace(meta.Name)
	if name == "" || !agentcli.CanRenameHistory(adapterID) {
		return
	}
	said := meta.AgentSessionID + "\n" + name
	if was, _ := a.namesShared.Swap(sessionID, said); was == said {
		return
	}
	go func() {
		if err := agentcli.RenameHistory(adapterID, meta.Cwd, meta.AgentSessionID, name); err != nil {
			// Not written down yet, most likely: the next turn's end tries again.
			a.namesShared.CompareAndDelete(sessionID, said)
		}
	}()
}
