package bots

import "qterm/internal/chat"

// Reply is what a bot said in one turn of its conversation. The unread ones are
// counted by it, and the chat views place their New line the same way
// (packages/ui/src/features/chat/botReplies.ts): change the two together.
type Reply struct {
	// FirstID and ItemID are the first and last things said in the turn.
	FirstID string
	ItemID  string
}

// Replies lists a conversation's, one for each turn the bot spoke in. While
// working, the last turn is still being written, so it isn't one yet.
func Replies(items []chat.Item, working bool) []Reply {
	var out []Reply
	open := false
	for _, it := range items {
		switch {
		case it.Kind == "user":
			open = false
		case it.Kind != "assistant" || IsSilentReply(it.Text):
		case open:
			out[len(out)-1].ItemID = it.ID
		default:
			out, open = append(out, Reply{FirstID: it.ID, ItemID: it.ID}), true
		}
	}
	if working && open {
		out = out[:len(out)-1]
	}
	return out
}

// UnreadAfter is how many replies are left unread once one has been on screen.
// One that isn't among them (the conversation was rewound, or started over)
// leaves no more unread than there are replies.
func UnreadAfter(unread int, replies []Reply, itemID string) int {
	left := len(replies)
	for i, r := range replies {
		if r.ItemID == itemID {
			left = len(replies) - 1 - i
			break
		}
	}
	return min(unread, left)
}
