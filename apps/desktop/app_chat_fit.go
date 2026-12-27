package main

import (
	"fmt"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/config"
)

// What a chat was set to, held to what its agent and model can do. What a model
// or an agent has comes from it, never from a fixed list; what it lacks is kept
// in mind for the next one that has it.

// knownModel is what is known of one of an agent's models, nil when that is
// nothing. "" is its default, which comes first.
func (a *App) knownModel(adapterID, model string) *chat.ModelInfo {
	if a.chatCatalog == nil {
		return nil
	}
	for i, m := range a.chatCatalog.KnownModels(adapterID) {
		if m.ID == model || (model == "" && i == 0) {
			return &m
		}
	}
	return nil
}

// levelsOf is the effort levels a model has; nil when nothing is known of what
// the agent offers. A model it runs but doesn't list has those of the ones it does.
func (a *App) levelsOf(adapterID, model string) []string {
	m := a.knownModel(adapterID, model)
	if m == nil {
		m = a.knownModel(adapterID, "")
	}
	switch {
	case m == nil:
		return nil
	case m.Efforts == nil:
		return []string{}
	}
	return m.Efforts
}

// agentModes is the permission modes an agent can be held to; nil for all.
func (a *App) agentModes(adapterID string) []string {
	provider, ok := a.chatProvider(adapterID)
	if !ok {
		return nil
	}
	return core.ProviderModes(provider)
}

func (a *App) fitMode(sessionID string) (mode string, changed bool) {
	adapterID := a.sessionAdapter(sessionID)
	return a.chat.FitMode(sessionID, a.agentModes(adapterID), a.knownModel(adapterID, a.chat.Model(sessionID)))
}

// exceedsMode is why an agent can't be held to a mode, "" when it can or when the
// mode isn't known.
func (a *App) exceedsMode(adapterID, limit string) error {
	if limit == "" {
		return nil
	}
	if chat.ModeRank(chat.ModeInForce(limit, a.agentModes(adapterID), nil)) <= chat.ModeRank(limit) {
		return nil
	}
	return fmt.Errorf("%s always runs without asking, which is more than this session may do. Pick another agent.", agentName(adapterID))
}

// boostsInForce is, of what is turned on for a chat, what its model has.
func (a *App) boostsInForce(sessionID string) chat.Boosts {
	return a.chat.Boosts(sessionID).On(a.knownModel(a.sessionAdapter(sessionID), a.chat.Model(sessionID)))
}

// applyBoosts tells the running agent what is on. again says it even where that
// is what it was last told: a move to another model may have put it back.
func (a *App) applyBoosts(sessionID string, again bool) error {
	want := a.boostsInForce(sessionID)
	a.acpMu.Lock()
	s := a.acpSessions[sessionID]
	if s == nil || s.conn == nil || (s.boosts == want && (!again || want == chat.Boosts{})) {
		a.acpMu.Unlock()
		return nil
	}
	s.boosts = want
	a.acpMu.Unlock()
	return core.SetChatBoosts(s.conn, want)
}

// ChatSetBoosts turns faster answers or ultracode on or off, for this chat only.
func (a *App) ChatSetBoosts(sessionID string, boosts chat.Boosts) (chat.State, error) {
	if a.chat == nil {
		return chat.State{SessionID: sessionID}, fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return a.chat.Snapshot(sessionID), err
	}
	if next := a.chat.Next(sessionID); next != nil {
		next.Chosen.Boosts = boosts
		return a.keepNext(sessionID, *next), nil
	}
	return a.setBoosts(sessionID, boosts), a.applyBoosts(sessionID, false)
}

func boostsFrom(saved *config.ChatBoosts) chat.Boosts {
	if saved == nil {
		return chat.Boosts{}
	}
	return chat.Boosts{Speed: saved.Speed, Ultracode: saved.Ultracode}
}

func savedBoosts(b chat.Boosts) *config.ChatBoosts {
	if b == (chat.Boosts{}) {
		return nil
	}
	return &config.ChatBoosts{Speed: b.Speed, Ultracode: b.Ultracode}
}

func (a *App) setBoosts(sessionID string, boosts chat.Boosts) chat.State {
	a.updateSessionMeta(sessionID, func(s *config.SessionMeta) { s.Boosts = savedBoosts(boosts) })
	return a.chat.SetBoosts(sessionID, boosts)
}

// modelsListed takes in what an agent offers, just heard from it. What the chat
// was set to went by the last list: what this one says otherwise is put right.
func (a *App) modelsListed(sessionID, adapterID string, conn core.ChatConnection, list []core.ChatModel) {
	if len(list) == 0 {
		return
	}
	if list = a.keepModels(adapterID, list); a.answering(sessionID) == adapterID {
		a.emit("chat:models", a.buildChatModelsSnap(sessionID, adapterID, list))
	}
	if a.chat == nil || conn == nil || a.sessionAdapter(sessionID) != adapterID {
		return
	}
	if effort, changed := a.chat.CarryEffort(sessionID, a.levelsOf(adapterID, a.chat.Model(sessionID))); changed {
		_ = conn.SetEffort(effort)
	}
	_ = a.applyBoosts(sessionID, false)
	if mode, changed := a.fitMode(sessionID); changed {
		_ = conn.SetPermissionMode(mode)
	}
}

// SetModels implements core.ChatModelsHost.
func (h *chatHostBridge) SetModels(models []core.ChatModel) {
	if h.retired.Load() {
		return
	}
	if conn, ok := h.app.acpConn(h.sessionID); ok {
		h.app.modelsListed(h.sessionID, h.app.sessionAdapter(h.sessionID), conn, models)
	}
}
