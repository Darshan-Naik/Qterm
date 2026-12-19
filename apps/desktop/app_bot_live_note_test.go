package main

import "testing"

func TestBotNoteLine(t *testing.T) {
	if got := botNoteLine("\n\n## Done\nmore"); got != "Done" {
		t.Fatalf("first line %q", got)
	}
	long := ""
	for i := 0; i < 200; i++ {
		long += "x"
	}
	if got := []rune(botNoteLine(long)); len(got) != botNoteMaxRunes {
		t.Fatalf("clip to %d, got %d", botNoteMaxRunes, len(got))
	}
}

func TestBotChatNotes(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	// A silent reply says nothing beside the face.
	a.noteBotTurnEnd("bot-s1", "—")
	if a.botChatNote("b1") != nil {
		t.Fatal("silent reply should leave no note")
	}
	a.noteBotTurnEnd("bot-s1", "Merged the PR.\nDetails below.")
	n := a.botChatNote("b1")
	if n == nil || n.Kind != "done" || n.Text != "Merged the PR." {
		t.Fatalf("reply note %+v", n)
	}
	// Workers and the user's own sessions aren't bots.
	a.noteBotTurnEnd("worker-s1", "hello")
	if a.botChatNote("b2") != nil {
		t.Fatal("no note for another bot")
	}
	a.noteBotApproval("bot-s1", "Run tests?")
	if n := a.botChatNote("b1"); n == nil || n.Kind != "needs-you" {
		t.Fatalf("approval note %+v", n)
	}
	// Settling an approval drops only an approval note.
	a.clearBotChatNote("bot-s1", "done")
	if a.botChatNote("b1") == nil {
		t.Fatal("kind filter dropped the wrong note")
	}
	a.clearBotChatNote("bot-s1", "needs-you")
	if a.botChatNote("b1") != nil {
		t.Fatal("approval note should go")
	}
	// With no job waiting on the user, the face carries the chat note.
	a.noteBotTurnEnd("bot-s1", "Hi")
	snap, err := a.GetBotOverlay("b1")
	if err != nil || snap.Note == nil || snap.Note.Kind != "done" {
		t.Fatalf("snapshot note %+v %v", snap.Note, err)
	}
}
