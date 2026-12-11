package appwin

import "strings"

// Stable window names for the multi-window foundation.
// Create windows lazily via Registry.Ensure; only Main is required at startup.
const (
	Main    = "main"
	Review  = "review"
	Diff    = "diff"
	Browser = "browser"
	Session = "session"
	Prompt  = "prompt"

	// BotBubblePrefix + bot id → floating face window.
	BotBubblePrefix = "bot-bubble:"
	// BotChatPrefix + bot id → floating chat popover.
	BotChatPrefix = "bot-chat:"

	// BrowserPrefix names in-app browser tab webviews as browser:<tabID>.
	BrowserPrefix = "browser:"
)

// PanelKinds are undockable workspace surfaces (not Main / Prompt).
var PanelKinds = []string{Review, Diff, Browser, Session}

// IsPanel reports whether name is an undockable panel window.
func IsPanel(name string) bool {
	switch name {
	case Review, Diff, Browser, Session:
		return true
	default:
		return false
	}
}

// BotBubble returns the named-window id for a bot's floating face.
func BotBubble(botID string) string {
	return BotBubblePrefix + strings.TrimSpace(botID)
}

// BotChat returns the named-window id for a bot's floating chat popover.
func BotChat(botID string) string {
	return BotChatPrefix + strings.TrimSpace(botID)
}

// ParseBotBubbleID extracts the bot id from a bubble window name.
func ParseBotBubbleID(name string) (string, bool) {
	if !strings.HasPrefix(name, BotBubblePrefix) {
		return "", false
	}
	id := strings.TrimSpace(strings.TrimPrefix(name, BotBubblePrefix))
	if id == "" {
		return "", false
	}
	return id, true
}

// ParseBotChatID extracts the bot id from a chat overlay window name.
func ParseBotChatID(name string) (string, bool) {
	if !strings.HasPrefix(name, BotChatPrefix) {
		return "", false
	}
	id := strings.TrimSpace(strings.TrimPrefix(name, BotChatPrefix))
	if id == "" {
		return "", false
	}
	return id, true
}

// BrowserTab returns the named-window id for a browser tab.
func BrowserTab(tabID string) string {
	tabID = strings.TrimSpace(tabID)
	if tabID == "" {
		return ""
	}
	return BrowserPrefix + tabID
}

// ParseBrowserTab extracts a tab id from a named browser window, if any.
func ParseBrowserTab(name string) (tabID string, ok bool) {
	if !strings.HasPrefix(name, BrowserPrefix) {
		return "", false
	}
	tabID = strings.TrimPrefix(name, BrowserPrefix)
	if tabID == "" {
		return "", false
	}
	return tabID, true
}
