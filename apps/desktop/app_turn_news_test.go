package main

import "testing"

func TestTurnIsNews(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	for _, c := range []struct {
		session, reply string
		news           bool
	}{
		{"user-s1", "Done.", true},
		{"user-s1", "", true},
		{"bot-s1", "PR 42 is ready.", true},
		{"bot-s1", "—", false},
		{"worker-s1", "All green.", false},
	} {
		if got := a.turnIsNews(c.session, c.reply); got != c.news {
			t.Errorf("turnIsNews(%s, %q) = %v", c.session, c.reply, got)
		}
	}
	// A hook's turn end doesn't carry the reply: the last one on record says it.
	a.recordTurnEnd("bot-s1", turnEnd{reply: "—"})
	a.recordTurnEnd("user-s1", turnEnd{reply: "—"})
	if !a.quietTurn("bot-s1") || a.quietTurn("user-s1") {
		t.Fatal("only a bot with nothing to say ends quietly")
	}
}
