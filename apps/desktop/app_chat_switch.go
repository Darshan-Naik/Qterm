package main

import (
	"fmt"
	"strings"

	"qterm/internal/agentcli"
	"qterm/internal/config"
)

// switchBriefChars keeps the hand-off a new agent starts with short: the
// latest part of the conversation, not all of it.
const switchBriefChars = 24_000

// switchBriefIntro frames the hand-off in the new agent's instructions.
const switchBriefIntro = "You are continuing an in-progress coding session handed off from another agent in this same chat. Treat the context hand-off below as prior history: verify current files on disk before editing, avoid redoing completed work, and pick up cleanly from the user's next message without replying to this hand-off."

// ChatSwitchAdapter moves a chat session to another agent in place: same
// session, same tab, the earlier timeline kept above. The old agent's chat
// is closed and the new one starts with a short hand-off of the
// conversation so far. The same agent just switches model. Another agent
// waits until the turn under way is stopped or done.
func (a *App) ChatSwitchAdapter(sessionID, adapterID, model string) (ChatModelsSnap, error) {
	return a.chatSwitchAdapter(sessionID, adapterID, model, "")
}

// ChatSwitchAdapterWithBrief moves a chat session to another agent using an
// explicit context hand-off brief reviewed or edited by the user.
func (a *App) ChatSwitchAdapterWithBrief(sessionID, adapterID, model, customBrief string) (ChatModelsSnap, error) {
	return a.chatSwitchAdapter(sessionID, adapterID, model, customBrief)
}

func (a *App) chatSwitchAdapter(sessionID, adapterID, model, customBrief string) (ChatModelsSnap, error) {
	sessionID = strings.TrimSpace(sessionID)
	adapterID = strings.TrimSpace(adapterID)
	model = strings.TrimSpace(model)
	if a.chat == nil {
		return ChatModelsSnap{}, fmt.Errorf("chat is not ready")
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return ChatModelsSnap{}, fmt.Errorf("session not found")
	}
	current := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	if adapterID == "" || adapterID == current {
		if _, err := a.ChatSetModel(sessionID, model); err != nil {
			return ChatModelsSnap{}, err
		}
		return a.buildChatModelsSnap(sessionID, current, nil), nil
	}
	// A bot's or an orchestrator's session keeps the agent it was given.
	if err := a.guardUserLifecycle(sessionID); err != nil {
		return ChatModelsSnap{}, err
	}
	// Moving tears down the live connection, so never mid-turn.
	if a.chat.IsBusy(sessionID) {
		return ChatModelsSnap{}, fmt.Errorf("Stop the agent to switch agents.")
	}
	if _, ok := a.chatProvider(adapterID); !ok {
		return ChatModelsSnap{}, fmt.Errorf("That agent has no chat mode.")
	}

	// Written before anything changes, while it still names the old agent.
	brief := strings.TrimSpace(customBrief)
	if brief == "" {
		brief = strings.TrimSpace(a.conversationBrief(sessionID, switchBriefChars))
	} else if len(brief) > switchBriefChars {
		brief = brief[len(brief)-switchBriefChars:]
	}
	if brief != "" {
		a.switchBriefs.Store(sessionID, switchBriefIntro+"\n\n"+brief)
	} else {
		a.switchBriefs.Delete(sessionID)
	}

	if err := a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == sessionID {
				cfg.Sessions[i].AdapterID = adapterID
				cfg.Sessions[i].AgentCLI = adapterID
				// The new agent starts its own conversation.
				cfg.Sessions[i].AgentSessionID = ""
				return
			}
		}
	}); err != nil {
		a.switchBriefs.Delete(sessionID)
		return ChatModelsSnap{}, err
	}
	a.closeACP(sessionID)
	a.chatCtxMu.Lock()
	delete(a.chatContext, sessionID)
	a.chatCtxMu.Unlock()
	notice := ""
	if strings.TrimSpace(brief) != "" {
		notice = "Handed off to " + agentName(adapterID)
		if model != "" {
			notice += " · " + model
		}
	}
	a.chat.SwitchAgent(sessionID, model, notice)
	if a.app != nil {
		a.emit("sessions:changed")
	}
	snap := a.buildChatModelsSnap(sessionID, adapterID, nil)
	if a.app != nil {
		a.emit("chat:models", snap)
	}
	a.warmChat(sessionID)
	return snap, nil
}

// takeSwitchBrief is the hand-off waiting for the session's next agent.
func (a *App) takeSwitchBrief(sessionID string) string {
	v, ok := a.switchBriefs.LoadAndDelete(sessionID)
	if !ok {
		return ""
	}
	s, _ := v.(string)
	return s
}

// agentName is the agent's display name, or its id when unknown.
func agentName(adapterID string) string {
	if ad, ok := agentcli.Find(adapterID); ok && ad.Name() != "" {
		return ad.Name()
	}
	return adapterID
}

// withSwitchBrief adds a waiting hand-off to the start options' instructions.
func withSwitchBrief(instructions, brief string) string {
	brief = strings.TrimSpace(brief)
	if brief == "" {
		return instructions
	}
	if strings.TrimSpace(instructions) == "" {
		return brief
	}
	return instructions + "\n\n" + brief
}
