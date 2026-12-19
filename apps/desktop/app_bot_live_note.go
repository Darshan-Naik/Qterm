package main

import (
	"strconv"
	"strings"
	"time"

	"qterm/internal/appwin"
	"qterm/internal/bots"
	"qterm/internal/config"
)

// Notes a bot's own chat raises beside its face: an approval it is stopped
// on, or the opening line of the reply a turn ended with. A job waiting on
// the user still wins over these (see snapshotBot).

const botNoteMaxRunes = 140

func (a *App) botForSession(sessionID string) (config.BotMeta, bool) {
	sessionID = strings.TrimSpace(sessionID)
	if a == nil || a.store == nil || sessionID == "" {
		return config.BotMeta{}, false
	}
	for _, b := range a.ListBots() {
		if b.SessionID == sessionID {
			return b, true
		}
	}
	return config.BotMeta{}, false
}

// botNoteLine is the first non-empty line of text, clipped for a note.
func botNoteLine(text string) string {
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(strings.TrimLeft(strings.TrimSpace(line), "#>*- "))
		if line == "" {
			continue
		}
		runes := []rune(line)
		if len(runes) > botNoteMaxRunes {
			return string(runes[:botNoteMaxRunes-1]) + "…"
		}
		return line
	}
	return ""
}

func (a *App) botChatVisible(botID string) bool {
	if a == nil || a.windows == nil {
		return false
	}
	w, ok := a.windows.Get(appwin.BotChat(botID))
	return ok && w != nil && w.IsVisible()
}

// setBotChatNote records a note from a bot's own chat and offers it beside the face.
func (a *App) setBotChatNote(sessionID, kind, title, text string) {
	b, ok := a.botForSession(sessionID)
	if !ok {
		return
	}
	text = botNoteLine(text)
	if text == "" {
		return
	}
	// The user is already looking at the chat.
	if a.botChatVisible(b.ID) {
		return
	}
	note := BotOverlayNote{
		Key:   kind + ":" + strconv.FormatInt(time.Now().UnixNano(), 36),
		Kind:  kind,
		Title: title,
		Text:  text,
	}
	a.botLiveNoteMu.Lock()
	if a.botLiveNotes == nil {
		a.botLiveNotes = map[string]BotOverlayNote{}
	}
	a.botLiveNotes[b.ID] = note
	a.botLiveNoteMu.Unlock()
	a.emit("bot-overlay:changed", b.ID)
}

// clearBotChatNote drops a bot's chat note, optionally only one of a kind.
func (a *App) clearBotChatNote(sessionID, kind string) {
	b, ok := a.botForSession(sessionID)
	if !ok {
		return
	}
	a.botLiveNoteMu.Lock()
	cur, had := a.botLiveNotes[b.ID]
	if had && (kind == "" || cur.Kind == kind) {
		delete(a.botLiveNotes, b.ID)
	} else {
		had = false
	}
	a.botLiveNoteMu.Unlock()
	if had {
		a.emit("bot-overlay:changed", b.ID)
	}
}

func (a *App) botChatNote(botID string) *BotOverlayNote {
	a.botLiveNoteMu.Lock()
	defer a.botLiveNoteMu.Unlock()
	n, ok := a.botLiveNotes[botID]
	if !ok {
		return nil
	}
	return &n
}

// noteBotTurnEnd offers the opening of a bot's reply beside its face.
func (a *App) noteBotTurnEnd(sessionID, reply string) {
	if bots.IsSilentReply(reply) {
		return
	}
	a.setBotChatNote(sessionID, "done", "Replied", reply)
}

// noteBotApproval offers an approval a bot is stopped on beside its face.
func (a *App) noteBotApproval(sessionID, title string) {
	if strings.TrimSpace(title) == "" {
		title = "Waiting on your approval"
	}
	a.setBotChatNote(sessionID, "needs-you", "Needs your approval", title)
}
