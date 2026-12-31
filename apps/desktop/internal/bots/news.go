package bots

import "strings"

// Which of a bot's goings-on are news to the user: what the bot says to them,
// and nothing else. A worker reports to its bot, so how its turns end is
// between those two, as are the runs it keeps to itself; and a bot woken by a report
// often has nothing to add.

// SessionPart is what a session is to a bot.
type SessionPart int

const (
	// PartNone is a session no bot runs.
	PartNone SessionPart = iota
	// PartBot is a bot's own conversation.
	PartBot
	// PartKept is a session a bot has to itself: a worker, or what it runs in a
	// project.
	PartKept
)

// QuietTurnEnd reports whether a turn that ended with reply has nothing in it
// for the user, so nothing announces it.
func QuietTurnEnd(part SessionPart, reply string) bool {
	switch part {
	case PartKept:
		return true
	case PartBot:
		return IsSilentReply(reply)
	default:
		return false
	}
}

// HandOverMessage is what a bot doing a task itself is told mid-turn.
func HandOverMessage() string {
	return strings.Join([]string{
		limitMarker,
		"",
		"You are doing this yourself and the user is waiting. Unless the next step finishes it, call bot_dispatch now with a brief that includes what you have found so far, tell the user in one line if they asked for this, and end your turn. If you had already answered, reply with only \"" + NothingToSay + "\".",
		"",
		"(From the app, not the user.)",
	}, "\n")
}

const limitMarker = "[Hand this over]"

// IsJobNews reports whether a message in a bot's conversation is the bot's own
// bookkeeping: how its jobs and the sessions it follows are getting on. The bot
// tells the user what matters of it, so its conversation doesn't show these.
// News that piled up arrives as one message, so only its start is looked at.
func IsJobNews(text string) bool {
	return ParseJobMessage(text) != nil ||
		ParseFollowMessage(text) != nil ||
		strings.HasPrefix(text, limitMarker+"\n")
}
