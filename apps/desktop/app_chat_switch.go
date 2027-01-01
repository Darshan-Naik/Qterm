package main

import (
	"cmp"
	"fmt"
	"slices"
	"strings"

	"qterm/internal/agentcli"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/sessionhandoff"
)

// ChatSwitchAdapter picks who answers a chat's next message, in place: same
// session, same tab. Another agent is only set up, and gets the conversation so
// far with that message; until then the chat stays with the one it has, and
// picking that one again undoes it. With nothing said yet it moves at once.
//
// effort is the level picked along with the model; "" keeps the chat to the one
// it was at, or the nearest the new model has.
func (a *App) ChatSwitchAdapter(sessionID, adapterID, model, effort string) (ChatModelsSnap, error) {
	return a.chatSwitchAdapter(sessionID, agentMove{adapterID: adapterID, model: model, effort: effort})
}

func (a *App) chatSwitchAdapter(sessionID string, to agentMove) (ChatModelsSnap, error) {
	sessionID = strings.TrimSpace(sessionID)
	to.adapterID, to.model, to.effort = strings.TrimSpace(to.adapterID), strings.TrimSpace(to.model), strings.TrimSpace(to.effort)
	adapterID := to.adapterID
	if a.chat == nil {
		return ChatModelsSnap{}, fmt.Errorf("chat is not ready")
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return ChatModelsSnap{}, fmt.Errorf("session not found")
	}
	current := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	if adapterID == "" || adapterID == current {
		if err := a.keepAgent(sessionID, to); err != nil {
			return ChatModelsSnap{}, err
		}
		return a.buildChatModelsSnap(sessionID, current, nil), nil
	}
	// A bot's or an orchestrator's session keeps the agent it was given.
	if err := a.guardUserLifecycle(sessionID); err != nil {
		return ChatModelsSnap{}, err
	}
	// Moving tears down the live connection, so never mid-turn.
	if turn, _ := a.chat.Activity(sessionID); turn.Working || turn.Approvals > 0 {
		return ChatModelsSnap{}, fmt.Errorf("Stop the agent to switch agents.")
	}
	if _, ok := a.chatProvider(adapterID); !ok {
		return ChatModelsSnap{}, fmt.Errorf("That agent has no chat mode.")
	}
	// Moving ends the agent's process, and its turn with it.
	if a.chat.IsUnsettled(sessionID) {
		return ChatModelsSnap{}, fmt.Errorf("The agent is still working. Stop it first.")
	}
	a.loadChatHistory(sessionID)
	// Nothing was said yet, so there is nothing to hand over.
	if !a.chat.HasUserMessage(sessionID) {
		return a.moveChatToAgent(sessionID, to)
	}
	a.pickNext(sessionID, to)
	return a.buildChatModelsSnap(sessionID, adapterID, nil), nil
}

// agentMove is a chat going over to another agent.
type agentMove struct {
	adapterID string
	model     string
	// effort left empty keeps to the one in force, else to the one the user last
	// chose for that agent.
	effort string
	// owned: whoever set the session up moves it, not the user, and says itself
	// how hard it thinks.
	owned bool
	// mode is how much it may do; empty keeps the chat's.
	mode   string
	boosts chat.Boosts
	// sending: a message is on its way out behind this.
	sending bool
	// brief is the hand-off to give it; empty writes one.
	brief string
	// to has it start over in another folder. The agent may then be the one it
	// has, for one that can't resume a conversation elsewhere.
	to *spawnPlace
}

// moveChatToAgent is the switch itself, for callers who may make it.
func (a *App) moveChatToAgent(sessionID string, to agentMove) (ChatModelsSnap, error) {
	adapterID, model := to.adapterID, to.model
	if a.chat == nil {
		return ChatModelsSnap{}, fmt.Errorf("chat is not ready")
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return ChatModelsSnap{}, fmt.Errorf("session not found")
	}
	current := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	a.loadChatHistory(sessionID)

	// Written before anything changes, while it still names the old agent.
	brief := strings.TrimSpace(to.brief)
	if brief == "" {
		brief = a.briefFor(sessionID, sessionhandoff.Options{
			Limit: sessionhandoff.MaxInlineChars, CanLookUp: a.hasControlTools(adapterID),
		})
	}
	waiting, unused := a.handoffsWaiting().Get(sessionID)
	from := agentName(current)
	earlier := slices.Clone(meta.EarlierConversations)
	toModel := a.modelLabel(adapterID, model)
	was := config.EarlierConversation{
		AdapterID: current, ResumeID: meta.AgentSessionID, AccountID: cmp.Or(meta.AccountID, config.OwnAccount),
		Cwd:       a.chatCwd(meta),
		FromModel: a.modelLabel(current, a.chat.Model(sessionID)), ToModel: toModel,
	}
	switch {
	case unused:
		// An agent moved away from before it was sent anything has no part in
		// the conversation to keep.
		from = waiting.FromAgent
		if n := len(earlier); n > 0 {
			earlier[n-1].ToModel = toModel
			was = earlier[n-1]
		}
	case brief != "" && meta.AgentSessionID != "":
		earlier = append(earlier, was)
	}

	if err := a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			s := &cfg.Sessions[i]
			if s.ID != sessionID {
				continue
			}
			s.AdapterID = adapterID
			s.AgentCLI = adapterID
			// The new agent starts its own conversation.
			s.AgentSessionID = ""
			s.EarlierConversations = earlier
			// Those rewinds were of the old agent's record.
			s.RewoundFrom = nil
			if adapterID != current {
				s.AccountID = accountForSwitchedAgent(cfg, earlier, adapterID)
				s.Boosts = savedBoosts(to.boosts) // those on were the old one's
			}
			if to.to == nil {
				s.NextAgent = nil
			}
			return
		}
	}); err != nil {
		return ChatModelsSnap{}, err
	}
	if to.to != nil {
		a.rehomeSession(sessionID, *to.to)
	}
	if brief != "" {
		_ = a.handoffsWaiting().Set(sessionID, sessionhandoff.Pending{FromAgent: from, Brief: brief})
	} else {
		a.handoffsWaiting().Clear(sessionID)
	}
	a.closeACP(sessionID)
	a.chatCtxMu.Lock()
	delete(a.chatContext, sessionID)
	a.chatCtxMu.Unlock()
	effort, boosts := to.effort, to.boosts
	if effort == "" && !to.owned {
		effort = cmp.Or(a.chat.Choices(sessionID).Effort, a.chat.Snapshot(sessionID).Effort)
	}
	if effort == "" {
		effort = a.savedEffort(meta, adapterID)
	}
	if adapterID == current {
		boosts = a.chat.Boosts(sessionID)
	}
	a.chat.SwitchAgent(sessionID, chat.AgentSwitch{
		To:        handedBy(chat.Handoff{AgentID: adapterID, AgentName: agentName(adapterID)}, was),
		Model:     model,
		Effort:    effort,
		Levels:    a.levelsOf(adapterID, model),
		Boosts:    boosts,
		HandsOver: brief != "",
		Mode:      to.mode,
		KeepNext:  to.to != nil,
		Sending:   to.sending,
	})
	a.fitMode(sessionID)
	if to.owned {
		a.rememberChatChoices(sessionID)
	} else {
		a.chooseForChat(sessionID)
	}
	if a.running() {
		a.emit("sessions:changed")
	}
	snap := a.buildChatModelsSnap(sessionID, adapterID, nil)
	if a.running() {
		a.emit("chat:models", snap)
	}
	a.warmChat(sessionID)
	return snap, nil
}

// accountForSwitchedAgent keeps the account this session last used for
// adapterID when switching back to it, falling back to the account in use.
func accountForSwitchedAgent(cfg *config.AppConfig, earlier []config.EarlierConversation, adapterID string) string {
	for i := len(earlier) - 1; i >= 0; i-- {
		part := earlier[i]
		if part.AdapterID != adapterID || part.AccountID == "" {
			continue
		}
		if part.AccountID == config.OwnAccount {
			return ""
		}
		if acc, ok := cfg.Account(adapterID, part.AccountID); ok {
			return acc.ID
		}
		break
	}
	return cfg.AccountInUse(adapterID)
}

// savedEffort is the effort the user last chose for an agent. A session somebody
// else set up starts without.
func (a *App) savedEffort(meta config.SessionMeta, adapterID string) string {
	if a.store == nil || meta.CreatedBy != "" || meta.BotID != "" || meta.ExtensionID != "" {
		return ""
	}
	return a.store.Get().ChatDefaults[adapterID].Effort
}

// agentName is the agent's display name, or its id when unknown.
func agentName(adapterID string) string {
	if ad, ok := agentcli.Find(adapterID); ok && ad.Name() != "" {
		return ad.Name()
	}
	return adapterID
}

// modelLabel is a model's name as the picker shows it; "" for the agent's
// default.
func (a *App) modelLabel(adapterID, model string) string {
	if model == "" || a.chatCatalog == nil {
		return model
	}
	for _, m := range a.chatCatalog.KnownModels(adapterID) {
		if m.ID == model && m.Label != "" {
			return m.Label
		}
	}
	return model
}

// hasControlTools: whether an agent's chat is given the app's own tools.
func (a *App) hasControlTools(adapterID string) bool {
	if ad, ok := agentcli.Find(adapterID); ok && !agentcli.TakesAppTools(ad) {
		return false
	}
	_, ok := a.chatProvider(adapterID)
	return ok
}
