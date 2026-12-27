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

// limitedManager keeps waits in a map, as the app keeps them on its sessions.
func limitedManager() (*Manager, func() []sentPrompt, map[string]*LimitWait) {
	m, sent := queueManager()
	kept := map[string]*LimitWait{}
	m.SetLimitKeeper(LimitKeeper{
		Load: func(id string) *LimitWait { return kept[id] },
		Save: func(id string, w *LimitWait) {
			if w == nil {
				delete(kept, id)
				return
			}
			kept[id] = w
		},
	})
	return m, sent, kept
}

func hitLimit(m *Manager, id string, resets time.Time) {
	m.UpsertItem("s1", Item{Kind: "notice", ID: id, Tone: "error", Text: "Usage limit reached.",
		Limit: &UsageLimit{ResetsAt: resets.UnixMilli()}})
	m.SetWorking("s1", false)
}

func waitsOn(m *Manager, id string) bool {
	for _, it := range m.Snapshot("s1").Items {
		if it.ID == id {
			return it.Limit != nil && it.Limit.AutoContinue
		}
	}
	return false
}

func TestLimitWaitIsKeptAndCarriedOn(t *testing.T) {
	m, sent, kept := limitedManager()
	var ends []TurnEvent
	m.SetTurnObserver(func(ev TurnEvent) {
		if !ev.Working {
			ends = append(ends, ev)
		}
	})
	m.Send("s1", "build it")
	hitLimit(m, "limit:1", time.Now().Add(time.Hour))
	if f := ends[0].Failure; f == nil || f.Kind != FailureLimit || f.ResetsAt == 0 || !m.FailedLast("s1") {
		t.Fatalf("the turn ended on a limit: %+v", f)
	}
	if err := m.SetAutoContinue("s1", "limit:1", true); err != nil {
		t.Fatal(err)
	}
	if kept["s1"] == nil || kept["s1"].ItemID != "limit:1" || !waitsOn(m, "limit:1") {
		t.Fatalf("kept %+v", kept["s1"])
	}
	if err := m.SendIfFree("s1", "news"); err == nil {
		t.Fatal("it carries on by itself, so it isn't free")
	}
	// The app's own message would only fail: it waits.
	if queued, _ := m.SubmitApp("s1", "a report", true); !queued || len(sent()) != 1 {
		t.Fatalf("sent %+v", sent())
	}
	if err := m.ResumeAfterLimit("s1"); err != nil {
		t.Fatal(err)
	}
	waitUntil(t, "the retry", func() bool { return len(sent()) == 2 })
	if got := sent()[1].text; got != "build it" {
		t.Fatalf("nothing came of it, so it goes again, first: %q", got)
	}
	if kept["s1"] != nil || waitsOn(m, "limit:1") {
		t.Fatal("no longer waiting")
	}
	waitUntil(t, "it to be under way", func() bool { return m.Snapshot("s1").Working })
	m.SetWorking("s1", false)
	if last := ends[len(ends)-1]; !last.Resumed || last.Failure != nil {
		t.Fatalf("it got through: %+v", last)
	}
	waitUntil(t, "the report", func() bool { return len(sent()) == 3 })
}

func TestTheUsersOwnMessageEndsTheWait(t *testing.T) {
	m, sent, kept := limitedManager()
	m.Send("s1", "build it")
	hitLimit(m, "limit:1", time.Now().Add(time.Hour))
	m.SetAutoContinue("s1", "limit:1", true)
	m.SubmitUser("s1", "never mind", nil)
	if kept["s1"] != nil || waitsOn(m, "limit:1") || len(sent()) != 2 {
		t.Fatalf("cancelled by the user's own send: %+v, sent %+v", kept["s1"], sent())
	}
}

func TestAWaitOutlivesTheApp(t *testing.T) {
	m, sent, kept := limitedManager()
	kept["s1"] = &LimitWait{At: time.Now().Add(-time.Minute).UnixMilli(), ItemID: "gone"}
	m.MergeHistory("s1", []Item{{Kind: "user", ID: "u1", Text: "look at this", ImageCount: 1}})
	if err := m.ResumeAfterLimit("s1"); err != nil {
		t.Fatal(err)
	}
	// Its image went with the app that sent it.
	if got := sent(); len(got) != 1 || got[0].text != CarryOn || kept["s1"] != nil {
		t.Fatalf("sent %+v, kept %+v", got, kept["s1"])
	}
}

func TestQueueWaitsOutALimit(t *testing.T) {
	m, sent := queueManager()
	m.Send("s1", "one")
	m.SubmitUser("s1", "two", nil)
	hitLimit(m, "limit:1", time.Now().Add(time.Hour))
	time.Sleep(20 * time.Millisecond)
	if len(sent()) != 1 {
		t.Fatalf("it would only fail too: %+v", sent())
	}
	m.SubmitUser("s1", "three", nil)
	waitUntil(t, "the queue to go", func() bool { return len(sent()) == 2 })
	if sent()[1].text != "two" {
		t.Fatalf("in order: %+v", sent())
	}
}

func TestSetLimitReset(t *testing.T) {
	m, _ := queueManager()
	m.Send("s1", "one")
	m.UpsertItem("s1", Item{Kind: "notice", ID: "n", Tone: "error", Text: "You have hit your usage limit."})
	if m.SetLimitReset("s1", "n", 5) {
		t.Fatal("still at it")
	}
	m.SetWorking("s1", false)
	if !m.SetLimitReset("s1", "n", 5) {
		t.Fatal("it is where the limit left it")
	}
	if it, _ := m.itemByID(m.chats["s1"], "n"); it.Limit == nil || it.Limit.ResetsAt != 5 {
		t.Fatalf("limit %+v", it.Limit)
	}
}
