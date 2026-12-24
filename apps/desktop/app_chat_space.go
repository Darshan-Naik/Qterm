package main

import (
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// ChatContextBreakdown says what is taking up the conversation's space.
// Agents that report only how full it is give totals and no parts.
func (a *App) ChatContextBreakdown(sessionID string) chat.ContextBreakdown {
	sessionID = strings.TrimSpace(sessionID)
	conn, ok := a.liveConn(sessionID)
	last := a.ChatContext(sessionID)
	out := chat.ContextBreakdown{Used: last.Used, Max: last.Max, Model: last.Model, Rows: []chat.ContextRow{}}
	if out.Max == 0 && a.chat != nil {
		st := a.chat.Snapshot(sessionID)
		out.Used, out.Max, out.Model = st.ContextUsed, st.ContextMax, st.Model
	}
	if !ok {
		return out
	}
	reader, ok := conn.(core.ChatContextReader)
	if !ok {
		return out
	}
	version := last.version
	parts, err := reader.ReadContext()
	if err != nil || parts == nil {
		return out
	}
	// The ring follows the breakdown when nothing fresher landed meanwhile.
	a.setChatContext(sessionID, parts.Used, parts.Max, version)
	if parts.Rows == nil {
		parts.Rows = []chat.ContextRow{}
	}
	return *parts
}
