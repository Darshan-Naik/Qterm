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
	// Tab is a workspace tab in a window of its own: a file, a diff, a review
	// or a pull request. One window each, as tab:<tab id>.
	Tab    = "tab"
	Prompt = "prompt"

	// BotBubblePrefix + bot id → floating face window.
	BotBubblePrefix = "bot-bubble:"
	// BotChatPrefix + bot id → floating chat popover.
	BotChatPrefix = "bot-chat:"
	// BotNotePrefix + bot id → speech note beside a bot's face.
	BotNotePrefix = "bot-note:"
	// BotMenu is the shared floating right-click menu for bot faces.
	BotMenu = "bot-menu"
	// BotPicker is the keyboard-driven list of bots the bots shortcut opens.
	BotPicker = "bot-picker"

	// NotchPrefix + display id and a count → the status island on a display.
	NotchPrefix = "notch:"

	// BrowserPrefix names in-app browser tab webviews as browser:<tabID>.
	BrowserPrefix = "browser:"

	// ExtensionPrefix names undocked extension windows as extension:<extID>/<winID>.
	ExtensionPrefix = "extension:"
)

// PanelKinds are undockable workspace surfaces (not Main / Prompt).
var PanelKinds = []string{Review, Diff, Browser, Session, Tab}

// IsPanel reports whether name is an undockable panel window.
func IsPanel(name string) bool {
	switch name {
	case Review, Diff, Browser, Session, Tab:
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

// BotNote returns the named-window id for the speech note beside a bot's face.
func BotNote(botID string) string {
	return BotNotePrefix + strings.TrimSpace(botID)
}

// Notch returns the named-window id for a notch panel.
func Notch(id string) string {
	return NotchPrefix + id
}

// IsOverlay reports whether name floats over other apps rather than being a
// window the user works in.
func IsOverlay(name string) bool {
	if name == Prompt || name == BotMenu || name == BotPicker {
		return true
	}
	for _, prefix := range []string{BotBubblePrefix, BotChatPrefix, BotNotePrefix, NotchPrefix} {
		if strings.HasPrefix(name, prefix) {
			return true
		}
	}
	return false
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

// Extension returns the named-window id for an extension window.
func Extension(extensionID, windowID string) string {
	extensionID = strings.TrimSpace(extensionID)
	windowID = strings.TrimSpace(windowID)
	if extensionID == "" || windowID == "" {
		return ""
	}
	return ExtensionPrefix + extensionID + "/" + windowID
}

// ParseExtension extracts extension and window ids from a named window.
func ParseExtension(name string) (extensionID, windowID string, ok bool) {
	if !strings.HasPrefix(name, ExtensionPrefix) {
		return "", "", false
	}
	rest := strings.TrimPrefix(name, ExtensionPrefix)
	ext, win, found := strings.Cut(rest, "/")
	ext = strings.TrimSpace(ext)
	win = strings.TrimSpace(win)
	if !found || ext == "" || win == "" {
		return "", "", false
	}
	return ext, win, true
}
