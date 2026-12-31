package claude

import (
	"time"

	"qterm/internal/chat"
)

// limitNotices words the usage limit. One is reported up to three times: an
// event with when it resets, the request failing, and a message in the agent's
// own words. The chat shows it once a turn, saying the most of what is known.
type limitNotices struct {
	// The window last reported used up, in seconds, for the turns that fail on
	// it after the one that was told.
	window int64
	// The turn it was last said in, and when that said it resets.
	said   bool
	turn   int
	resets int64
}

// reported: the limit was said to be used up. Once per window, not on every event.
func (l *limitNotices) reported(id string, turn int, resetsAt int64) (chat.Item, bool) {
	if l.said && l.window == resetsAt {
		return chat.Item{}, false
	}
	l.window = resetsAt
	return l.notice(id, turn, resetsAt, "")
}

// failed: a request failed on it, with the agent's own words for that, if any.
func (l *limitNotices) failed(id string, turn int, words string, now time.Time) (chat.Item, bool) {
	resetsAt := l.window
	if resetsAt <= now.Unix() {
		resetsAt = 0
	}
	return l.notice(id, turn, resetsAt, words)
}

func (l *limitNotices) notice(id string, turn int, resetsAt int64, words string) (chat.Item, bool) {
	// Told already this turn, and nothing new to add.
	if l.said && l.turn == turn && (l.resets != 0 || resetsAt == 0) {
		return chat.Item{}, false
	}
	l.said, l.turn, l.resets = true, turn, resetsAt
	it := chat.Item{Kind: "notice", ID: id, Tone: "error", Text: "Usage limit reached."}
	if resetsAt != 0 {
		it.Text += " It resets at " + time.Unix(resetsAt, 0).Local().Format("3:04 PM") + "."
		// The app can carry the turn on by itself once it resets.
		it.Limit = &chat.UsageLimit{ResetsAt: resetsAt * 1000}
		return it, true
	}
	// Its own words say which limit it was, as long as they still read as one:
	// carrying on by itself goes by the text.
	if own, ok := restoredLimit(id, words); ok {
		return own, true
	}
	return it, true
}

// restoredLimit is a message that only says a usage limit was hit, as the notice
// it was when it happened: all a saved conversation has of one.
func restoredLimit(id, text string) (chat.Item, bool) {
	it := chat.Item{Kind: "notice", ID: id, Tone: "error", Text: text}
	return it, chat.FailureOf(it).Kind == chat.FailureLimit
}
