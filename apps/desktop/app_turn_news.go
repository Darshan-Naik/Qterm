package main

import "qterm/internal/bots"

// Which turns are news when they end. Asked by whatever tells the user, so a
// banner, the sidebar and the menu bar leave the same ones out.

// turnIsNews reports whether a turn that ended with reply is something to tell
// the user. A bot's worker reports to its bot, a bot may have nothing to say,
// and a scheduled run says by itself when it matters.
func (a *App) turnIsNews(sessionID, reply string) bool {
	return !bots.QuietTurnEnd(a.sessionPart(sessionID), reply) &&
		(a.automations == nil || !a.automations.QuietRunIn(sessionID))
}

// quietTurn is the same for a turn end an agent's hooks report, which don't say
// what the reply was.
func (a *App) quietTurn(sessionID string) bool {
	return !a.turnIsNews(sessionID, a.lastTurnReply(sessionID))
}
