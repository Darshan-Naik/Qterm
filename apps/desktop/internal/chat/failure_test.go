package chat

import "testing"

func TestFailureOf(t *testing.T) {
	for text, want := range map[string]FailureKind{
		"You've hit your usage limit.":                         FailureLimit,
		"You have exceeded your current quota":                 FailureLimit,
		"429 RESOURCE_EXHAUSTED":                               FailureLimit,
		"You're out of credits":                                FailureLimit,
		"The agent stopped: it reached its turn limit.":        FailureOther,
		"The conversation hit its context limit":               FailureOther,
		"Too many requests, retrying":                          FailureOther,
		"Couldn't start the agent. Claude isn't installed.":    FailureNotInstalled,
		"npm error: some-package isn't installed in your tree": FailureOther,
	} {
		if got := FailureOf(Item{Kind: "notice", Text: text}).Kind; got != want {
			t.Errorf("%q: %s, want %s", text, got, want)
		}
	}
	if got := FailureOf(Item{Text: "x", Fixes: []Fix{{Kind: "sign-in"}}}).Kind; got != FailureSignIn {
		t.Errorf("sign-in: %s", got)
	}
	if got := FailureOf(Item{Text: "x", Fixes: []Fix{{Kind: "install"}}}).Kind; got != FailureNotInstalled {
		t.Errorf("install: %s", got)
	}
}

func TestATurnFailsForWhatStoppedIt(t *testing.T) {
	m, _ := queueManager()
	var last TurnEvent
	m.SetTurnObserver(func(ev TurnEvent) { last = ev })
	end := func(items ...Item) *Failure {
		_ = m.Send("s1", "go")
		for _, it := range items {
			m.UpsertItem("s1", it)
		}
		m.SetWorking("s1", false)
		return last.Failure
	}
	bad := func(id, text string) Item { return Item{Kind: "notice", ID: id, Tone: "error", Text: text} }
	if f := end(bad("a", "a hook failed"), Item{Kind: "assistant", ID: "r1", Text: "done"}); f != nil {
		t.Fatalf("it went on past that: %+v", f)
	}
	if f := end(bad(ServersNoticePrefix+"x", "a server is down")); f != nil {
		t.Fatalf("a tool server down ends nothing: %+v", f)
	}
	if f := end(bad("b", "Usage limit reached."), bad("c", "The request failed.")); f == nil || f.Kind != FailureLimit || f.ItemID != "b" {
		t.Fatalf("the one that says why: %+v", f)
	}
	_ = m.Send("s1", "go")
	m.UpsertItem("s1", bad("d", "aborted"))
	m.NoteStopping("s1")
	m.SetWorking("s1", false)
	if last.Failure != nil || !last.Interrupted || m.FailedLast("s1") {
		t.Fatalf("stopped is not failed: %+v", last)
	}
}
