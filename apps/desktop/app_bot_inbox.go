package main

import (
	"strings"

	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
)

// How many of a bot's replies the user hasn't seen, kept on the bot so it
// survives a restart and every window shows the same; and what a bot asked to
// have the user told, said with the reply it comes with.

// noteBotReply: a turn of a bot's ended. Its reply is unread until it has been
// on screen, whoever or whatever the turn was for.
func (a *App) noteBotReply(sessionID string) {
	bot, ok := a.botForOwnSession(sessionID)
	if !ok || a.chat == nil {
		return
	}
	items := a.chat.Snapshot(sessionID).Items
	replies := bots.Replies(items, false)
	if len(replies) == 0 || saidSince(items, replies[len(replies)-1].ItemID) {
		return // nothing for the user in this turn
	}
	a.setBotUnread(bot.ID, func(b *config.BotMeta) { b.Unread++ })
}

// saidSince reports whether a message came after an item.
func saidSince(items []chat.Item, itemID string) bool {
	for i := len(items) - 1; i >= 0 && items[i].ID != itemID; i-- {
		if items[i].Kind == "user" {
			return true
		}
	}
	return false
}

// MarkBotRead: this reply has been on screen. Counted from here rather than by
// the window that saw it, which may not have heard of a newer one yet.
func (a *App) MarkBotRead(botID, itemID string) {
	bot, ok := a.botByID(botID)
	if !ok || bot.Unread == 0 || a.chat == nil {
		return
	}
	a.loadChatHistory(bot.SessionID)
	now := a.chat.Snapshot(bot.SessionID)
	replies := bots.Replies(now.Items, now.Working)
	if left := bots.UnreadAfter(bot.Unread, replies, itemID); left != bot.Unread {
		a.setBotUnread(bot.ID, func(b *config.BotMeta) { b.Unread = left })
	}
}

func (a *App) setBotUnread(botID string, edit func(*config.BotMeta)) {
	_, _ = a.updateBotMeta(botID, edit)
	a.emit("bots:changed")
	a.emit("bot-overlay:changed", botID)
}

// noteBotAlert keeps what a bot asked to have the user told (notify_user) until
// its turn ends: one reply is one banner. False when it is on no turn.
func (a *App) noteBotAlert(sessionID, message string) bool {
	if a.budgets().Turn(sessionID) == "" {
		return false
	}
	a.botAlertMu.Lock()
	defer a.botAlertMu.Unlock()
	if a.botAlerts == nil {
		a.botAlerts = map[string]string{}
	}
	a.botAlerts[sessionID] = strings.TrimSpace(message)
	return true
}

// clearBotAlert: a new turn of the bot's begins.
func (a *App) clearBotAlert(sessionID string) {
	a.botAlertMu.Lock()
	defer a.botAlertMu.Unlock()
	delete(a.botAlerts, sessionID)
}

func (a *App) botAlert(sessionID string) string {
	a.botAlertMu.Lock()
	defer a.botAlertMu.Unlock()
	return a.botAlerts[sessionID]
}

// botSays is the line a bot's turn is announced with: what it asked to have said,
// else its reply without the connection warning it may open with.
func (a *App) botSays(sessionID, reply string) string {
	if alert := a.botAlert(sessionID); alert != "" {
		return alert
	}
	if bots.IsSilentReply(reply) {
		return ""
	}
	_, body := bots.SplitReply(reply)
	return body
}
