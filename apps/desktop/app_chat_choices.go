package main

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/sessionlaunch"
)

// What a chat runs with (mode, model, effort, when it summarises), kept on
// its session so a restart carries on the same way.

// initialChatChoices is what a session's chat starts out with.
func (a *App) initialChatChoices(sessionID string) chat.Choices {
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.Chat == nil {
		return chat.Choices{}
	}
	return chat.Choices{Mode: meta.Chat.PermissionMode, Model: meta.Chat.Model, Effort: meta.Chat.Effort}
}

// rememberChatChoices records what is chosen for a session's chat now. Full
// access is never carried over a restart: it has to be turned on each time,
// deliberately.
func (a *App) rememberChatChoices(sessionID string) {
	if a.chat == nil {
		return
	}
	now := a.chat.Choices(sessionID)
	if now.Mode == chat.ModeFullAccess || now.Mode == chat.ModeAsk {
		now.Mode = ""
	}
	a.updateChatChoices(sessionID, func(c *config.ChatChoices) {
		c.PermissionMode, c.Model, c.Effort = now.Mode, now.Model, now.Effort
	})
}

// dropEffortFor lets go of the effort chosen for a chat when the model it moves
// to doesn't have that level: the agent would refuse it. Reports whether it did.
func (a *App) dropEffortFor(sessionID, model string) bool {
	effort := a.chat.Choices(sessionID).Effort
	if effort == "" || model == "" || a.chatCatalog == nil {
		return false
	}
	models := a.chatCatalog.KnownModels(a.sessionAdapter(sessionID))
	i := slices.IndexFunc(models, func(m chat.ModelInfo) bool { return m.ID == model })
	if i < 0 || slices.Contains(models[i].Efforts, effort) {
		return false
	}
	a.chat.SetEffort(sessionID, "")
	return true
}

// ChatDefaults is what each agent's next chats start with: what the user last
// chose for one. Full access is left out, as it is over a restart.
func (a *App) ChatDefaults() map[string]config.ChatChoices {
	if a.store == nil {
		return nil
	}
	return a.store.Get().ChatDefaults
}

// startingChoices is what a session the user starts begins with. One made for
// a bot, an orchestrator, an automation or an extension is set up by whoever made it,
// and one that carries a conversation on keeps to that.
func (a *App) startingChoices(spec sessionlaunch.Spec) *config.ChatChoices {
	if a.store == nil || spec.CreatedBy != "" || spec.BotID != "" || spec.ExtensionID != "" || spec.ResumeID != "" {
		return nil
	}
	c, ok := a.store.Get().ChatDefaults[strings.TrimSpace(spec.AdapterID)]
	if !ok {
		return nil
	}
	return &c
}

// chooseForChat records what the user just picked in a chat: for the session,
// and as the start of the agent's next chats.
func (a *App) chooseForChat(sessionID string) {
	a.rememberChatChoices(sessionID)
	if a.store == nil || a.guardUserLifecycle(sessionID) != nil {
		return
	}
	meta, ok := a.sessionMeta(sessionID)
	adapterID := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	if !ok || adapterID == "" || meta.CreatedBy != "" {
		return
	}
	now := a.chat.Choices(sessionID)
	was := a.store.Get().ChatDefaults[adapterID]
	next := config.ChatChoices{PermissionMode: now.Mode, Model: now.Model, Effort: now.Effort}
	switch now.Mode {
	case chat.ModeFullAccess:
		next.PermissionMode = was.PermissionMode
	case chat.ModeAsk:
		next.PermissionMode = ""
	}
	if next == was {
		return
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		all := maps.Clone(cfg.ChatDefaults)
		if all == nil {
			all = map[string]config.ChatChoices{}
		}
		all[adapterID] = next
		if next == (config.ChatChoices{}) {
			delete(all, adapterID)
		}
		cfg.ChatDefaults = all
	})
	a.emit("chat-defaults:changed")
}

func (a *App) updateChatChoices(sessionID string, change func(*config.ChatChoices)) {
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return
	}
	var was, next config.ChatChoices
	if meta.Chat != nil {
		was = *meta.Chat
	}
	next = was
	change(&next)
	if next == was {
		return
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID != sessionID {
				continue
			}
			if next == (config.ChatChoices{}) {
				cfg.Sessions[i].Chat = nil
			} else {
				cfg.Sessions[i].Chat = &next
			}
			return
		}
	})
}

// autoCompactAgent marks a session that leaves it to the agent, where the
// default for its next chats says otherwise.
const autoCompactAgent = -1

// autoCompactWindow is the size a chat is held to: its own, else the one
// last chosen for its agent. 0 leaves it to the agent.
func (a *App) autoCompactWindow(sessionID, adapterID string) int {
	if a.store == nil {
		return 0
	}
	if meta, ok := a.sessionMeta(sessionID); ok && meta.Chat != nil && meta.Chat.AutoCompactWindow != 0 {
		return max(0, meta.Chat.AutoCompactWindow)
	}
	return a.store.Get().AutoCompactWindows[adapterID]
}

// ChatSetAutoCompact sets how big the conversation may get before the agent
// summarises it; 0 leaves it to the agent. The size is fixed when the agent
// starts, so a running one is swapped for a new one that picks the
// conversation up.
func (a *App) ChatSetAutoCompact(sessionID string, window int) error {
	if a.chat == nil || a.store == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	if window != 0 && !slices.Contains(chat.AutoCompactWindows, window) {
		return fmt.Errorf("That size isn't available.")
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return fmt.Errorf("session not found")
	}
	adapterID := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	if a.autoCompactWindow(sessionID, adapterID) == window {
		return nil
	}
	// Work left in the background would go with the process.
	st := a.chat.Snapshot(sessionID)
	if st.Working || len(st.Approvals) > 0 || len(st.Queued) > 0 || len(st.BackgroundTasks) > 0 {
		return fmt.Errorf("The agent is still working. Stop it first, then try again.")
	}
	a.updateChatChoices(sessionID, func(c *config.ChatChoices) {
		c.AutoCompactWindow = window
		if window == 0 {
			c.AutoCompactWindow = autoCompactAgent
		}
	})
	_ = a.store.Update(func(cfg *config.AppConfig) {
		windows := maps.Clone(cfg.AutoCompactWindows)
		if windows == nil {
			windows = map[string]int{}
		}
		windows[adapterID] = window
		if window == 0 {
			delete(windows, adapterID)
		}
		cfg.AutoCompactWindows = windows
	})
	if !a.chatStarted(sessionID) {
		return nil
	}
	if err := a.restartChat(sessionID); err != nil {
		return fmt.Errorf("The agent didn't start again. Send a message to retry.")
	}
	return nil
}

// chatStarted reports whether the session's agent is running, or coming up.
func (a *App) chatStarted(sessionID string) bool {
	a.acpMu.Lock()
	defer a.acpMu.Unlock()
	return a.acpSessions[sessionID] != nil || a.acpStarts[sessionID] != nil
}

// restartChat swaps an idle session's agent for a new one on the same
// conversation. The timeline stays.
func (a *App) restartChat(sessionID string) error {
	a.closeACP(sessionID)
	// The new agent says for itself which tool servers didn't connect.
	for _, id := range a.chat.ItemIDsWithPrefix(sessionID, chat.ServersNoticePrefix) {
		a.chat.RemoveItem(sessionID, id)
	}
	_, err := a.ensureACP(sessionID)
	return err
}
