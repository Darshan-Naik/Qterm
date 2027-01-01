package main

import (
	"strings"

	"qterm/internal/appwin"
)

// parsePanelKey parses an undocked panel window key.
// Supports singleton kinds ("review", "diff", "browser", "session") as well as
// per-session and per-tab keys ("session:<sessionID>", "tab:<tabID>") so several
// can sit in windows of their own at once. sessionID is only for a session's.
func parsePanelKey(raw string) (baseKind, windowKey, sessionID string, ok bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", "", "", false
	}
	if prefix, rest, found := strings.Cut(raw, ":"); found {
		id := strings.TrimSpace(rest)
		if id == "" {
			return "", "", "", false
		}
		switch strings.ToLower(strings.TrimSpace(prefix)) {
		case appwin.Session:
			return appwin.Session, appwin.Session + ":" + id, id, true
		case appwin.Tab:
			return appwin.Tab, appwin.Tab + ":" + id, "", true
		}
		return "", "", "", false
	}
	lower := strings.ToLower(raw)
	// A tab's window is always for one tab.
	if !appwin.IsPanel(lower) || lower == appwin.Tab {
		return "", "", "", false
	}
	return lower, lower, "", true
}
