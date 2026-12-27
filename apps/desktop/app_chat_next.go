package main

import (
	"cmp"
	"fmt"
	"strings"

	"qterm/internal/chat"
	"qterm/internal/config"
)

// The agent picked to take a chat over. Picking one only sets it up: the chat is
// handed over when a message goes out (handOverTo), and until then stays with
// the agent it has. Whoever else is in charge of a session switches it there and
// then (moveChatToAgent).

// answering is the agent the chat's next message goes to.
func (a *App) answering(sessionID string) string {
	if a.chat != nil && sessionID != "" {
		if next := a.chat.Next(sessionID); next != nil {
			return next.AdapterID
		}
	}
	return a.sessionAdapter(sessionID)
}

// fitNext holds what the next agent was set up with to what it can do.
func (a *App) fitNext(next *chat.NextAgent) {
	next.Now = next.Chosen
	if levels := a.levelsOf(next.AdapterID, next.Chosen.Model); levels != nil && next.Chosen.Effort != "" {
		next.Now.Effort = chat.NearestEffort(next.Chosen.Effort, levels)
		next.Chosen.Effort = cmp.Or(next.Now.Effort, next.Chosen.Effort)
	}
	next.Now.Mode = chat.ModeInForce(next.Chosen.Mode, a.agentModes(next.AdapterID), a.knownModel(next.AdapterID, next.Chosen.Model))
}

// pickNext sets up another agent for the next message: with what was picked, then
// what is in force carried over, then what the user last chose for it.
func (a *App) pickNext(sessionID string, to agentMove) {
	meta, _ := a.sessionMeta(sessionID)
	from, effort := a.chat.Choices(sessionID), a.chat.Snapshot(sessionID).Effort
	if now := a.chat.Next(sessionID); now != nil {
		from = now.Chosen
	}
	next := chat.NextAgent{AdapterID: to.adapterID, Chosen: chat.Choices{
		Mode:   from.Mode,
		Model:  cmp.Or(to.model, a.store.Get().ChatDefaults[to.adapterID].Model),
		Effort: cmp.Or(to.effort, effort, from.Effort, a.savedEffort(meta, to.adapterID)),
	}}
	if to.model == "" {
		a.keepNext(sessionID, next)
		return
	}
	a.keepNextChoice(sessionID, next)
}

// keepNextChoice is keepNext after a model or effort was picked: the next chats
// of that agent start there too.
func (a *App) keepNextChoice(sessionID string, next chat.NextAgent) chat.State {
	a.fitNext(&next)
	a.startNextChatsWith(sessionID, next.AdapterID, func(c *config.ChatChoices) {
		c.Model, c.Effort = next.Chosen.Model, next.Chosen.Effort
	})
	return a.keepNext(sessionID, next)
}

// keepNext shows what the next agent is set up with, and keeps it over a restart.
func (a *App) keepNext(sessionID string, next chat.NextAgent) chat.State {
	a.fitNext(&next)
	mode := next.Chosen.Mode
	if mode == chat.ModeFullAccess {
		mode = "" // turned on each time, never brought back
	}
	a.updateSessionMeta(sessionID, func(s *config.SessionMeta) {
		s.NextAgent = &config.NextAgent{
			AdapterID: next.AdapterID, PermissionMode: mode, Model: next.Chosen.Model, Effort: next.Chosen.Effort,
			EffortSet: next.EffortSet, Boosts: savedBoosts(next.Chosen.Boosts), Brief: next.Brief,
		}
	})
	st := a.chat.SetNext(sessionID, &next)
	a.showAnswering(sessionID)
	return st
}

func (a *App) dropNext(sessionID string) {
	if a.chat == nil || a.chat.Next(sessionID) == nil {
		return
	}
	a.updateSessionMeta(sessionID, func(s *config.SessionMeta) { s.NextAgent = nil })
	a.chat.SetNext(sessionID, nil)
	a.showAnswering(sessionID)
}

// showAnswering has the composer offer what the agent answering next has.
func (a *App) showAnswering(sessionID string) {
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return
	}
	adapterID := a.answering(sessionID)
	a.emit("chat:models", a.buildChatModelsSnap(sessionID, adapterID, nil))
	commands := []chat.CommandInfo{}
	if a.chatCatalog != nil {
		commands = append(commands, a.chatCatalog.KnownCommands(adapterID, a.chatCwd(meta))...)
	}
	a.emit("chat:commands", map[string]any{"sessionId": sessionID, "commands": commands})
	a.emit("sessions:changed")
}

// savedNext is the agent picked before the app was closed, nothing having been
// sent since.
func (a *App) savedNext(sessionID string) *chat.NextAgent {
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.NextAgent == nil {
		return nil
	}
	saved := meta.NextAgent
	if _, ok := a.chatProvider(saved.AdapterID); !ok {
		return nil
	}
	next := chat.NextAgent{
		AdapterID: saved.AdapterID, EffortSet: saved.EffortSet, Brief: saved.Brief,
		Chosen: chat.Choices{
			Mode: chat.NormalizePermissionMode(saved.PermissionMode), Model: saved.Model, Effort: saved.Effort,
			Boosts: boostsFrom(saved.Boosts),
		},
	}
	a.fitNext(&next)
	return &next
}

// keepAgent: the agent the chat has was picked again. It goes on as if no other
// had been, with what the user set on purpose meanwhile.
func (a *App) keepAgent(sessionID string, to agentMove) error {
	level := to.effort
	if next := a.chat.Next(sessionID); next != nil {
		a.dropNext(sessionID)
		if next.Chosen.Mode != a.chat.Choices(sessionID).Mode {
			if _, err := a.ChatSetPermissionMode(sessionID, next.Chosen.Mode); err != nil {
				return err
			}
		}
		// A level only carried there and back may have come down on the way; its own
		// is still here.
		levels := a.levelsOf(a.sessionAdapter(sessionID), cmp.Or(to.model, a.chat.Model(sessionID)))
		if !next.EffortSet && level == chat.NearestEffort(next.Chosen.Effort, levels) {
			level = ""
		}
	}
	if to.model != a.chat.Choices(sessionID).Model {
		if _, err := a.ChatSetModel(sessionID, to.model); err != nil {
			return err
		}
	}
	if level != "" && level != a.chat.InForce(sessionID).Effort {
		_, err := a.ChatSetEffort(sessionID, level)
		return err
	}
	return nil
}

// handOverTo gives a chat to the agent picked for it, its message right behind.
func (a *App) handOverTo(sessionID string, next chat.NextAgent) {
	if _, err := a.moveChatToAgent(sessionID, agentMove{
		adapterID: next.AdapterID, model: next.Chosen.Model, effort: next.Chosen.Effort, owned: true,
		mode: next.Chosen.Mode, boosts: next.Chosen.Boosts, brief: next.Brief, sending: true,
	}); err != nil {
		println("hand over:", err.Error())
	}
}

// settleAgent hands the chat over ahead of a step that isn't a message but is for
// the agent picked. One in the middle of something stays.
func (a *App) settleAgent(sessionID string) {
	next := a.chat.Next(sessionID)
	if next == nil {
		return
	}
	a.dropNext(sessionID)
	if !a.chat.IsUnsettled(sessionID) {
		a.handOverTo(sessionID, *next)
	}
}

// ChatSetHandoffBrief sets what the agent picked next is told of the conversation,
// in the user's words; "" has the app write it.
func (a *App) ChatSetHandoffBrief(sessionID, brief string) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardChatUser(sessionID); err != nil {
		return err
	}
	next := a.chat.Next(sessionID)
	if next == nil {
		return fmt.Errorf("No other agent is picked.")
	}
	next.Brief = strings.TrimSpace(brief)
	a.keepNext(sessionID, *next)
	return nil
}
