package chat

import (
	"testing"
	"time"
)

func TestRetryCarriesOnWhenTheTurnGotSomewhere(t *testing.T) {
	m, sent := queueManager()
	m.Send("s1", "build it")
	m.SetWorking("s1", false)
	if err := m.Retry("s1"); err != nil {
		t.Fatal(err)
	}
	if got := sent(); got[len(got)-1].text != "build it" {
		t.Fatalf("nothing came of it, so it goes again: %+v", got)
	}
	m.UpsertItem("s1", Item{Kind: "assistant", ID: "a1", Text: "working on it"})
	m.SetWorking("s1", false)
	m.Retry("s1")
	if got := sent(); got[len(got)-1].text != CarryOn {
		t.Fatalf("it got somewhere, so it carries on: %+v", got)
	}
}

func TestAutoContinueWhenTheLimitResets(t *testing.T) {
	m, sent := queueManager()
	m.Send("s1", "build it")
	m.UpsertItem("s1", Item{Kind: "notice", ID: "limit:1", Tone: "error", Text: "Usage limit reached.",
		Limit: &UsageLimit{ResetsAt: time.Now().Add(-LimitResetSlack).UnixMilli()}})
	m.SetWorking("s1", false)
	if err := m.SetAutoContinue("s1", "limit:1", true); err != nil {
		t.Fatal(err)
	}
	waitUntil(t, "the retry", func() bool { return len(sent()) == 2 })
	st := m.Snapshot("s1")
	for _, it := range st.Items {
		if it.ID == "limit:1" && it.Limit.AutoContinue {
			t.Fatal("the switch goes off once it has fired")
		}
	}

	// Sending by hand cancels a pending carry-on.
	m.SetWorking("s1", false)
	m.UpsertItem("s1", Item{Kind: "notice", ID: "limit:2", Limit: &UsageLimit{ResetsAt: time.Now().Add(time.Hour).UnixMilli()}})
	m.SetAutoContinue("s1", "limit:2", true)
	m.SubmitUser("s1", "never mind", nil)
	for _, it := range m.Snapshot("s1").Items {
		if it.ID == "limit:2" && it.Limit.AutoContinue {
			t.Fatal("cancelled by the user's own send")
		}
	}
}
