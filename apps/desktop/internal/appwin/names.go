package appwin

import "strings"

// Stable window names for the multi-window foundation.
// Create windows lazily via Registry.Ensure; only Main is required at startup.
const (
	Main   = "main"
	Review = "review"
	Prompt = "prompt"

	// BotBubblePrefix + bot id → floating face window.
	BotBubblePrefix = "bot-bubble:"
	// BotChatPrefix + bot id → floating chat popover.
	BotChatPrefix = "bot-chat:"
)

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
