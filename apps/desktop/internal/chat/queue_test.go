package chat

import (
	"sync"
	"testing"
	"time"
)

type sentPrompt struct {
	text string
	d    Delivery
}

func queueManager() (*Manager, func() []sentPrompt) {
	var mu sync.Mutex
	var sent []sentPrompt
	m := NewManager(nil, func(_ string, prompt string, d Delivery) error {
		mu.Lock()
		sent = append(sent, sentPrompt{prompt, d})
		mu.Unlock()
		return nil
	})
	return m, func() []sentPrompt {
		mu.Lock()
		defer mu.Unlock()
		return append([]sentPrompt(nil), sent...)
	}
}

func waitUntil(t *testing.T, what string, ok func() bool) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if ok() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

func TestSubmitUserQueuesWhileBusyAndDrainsInOrder(t *testing.T) {
	m, sent := queueManager()
	img := []Image{{MediaType: "image/png", Data: "aW1n"}}
	if queued, err := m.SubmitUser("s1", "first", img); err != nil || queued {
		t.Fatalf("an idle agent takes the message now: queued=%v err=%v", queued, err)
	}
	if got := sent(); len(got) != 1 || len(got[0].d.Images) != 1 {
		t.Fatalf("first send should carry its image: %+v", got)
	}
	if st := m.Snapshot("s1"); st.Items[0].ImageCount != 1 {
		t.Fatalf("the user item counts its attachments: %+v", st.Items[0])
	}
	if queued, _ := m.SubmitUser("s1", "second", nil); !queued {
		t.Fatal("a busy agent queues the message")
	}
	m.SubmitUser("s1", "third", img)
	st := m.Snapshot("s1")
	if len(st.Queued) != 2 || st.Queued[0].Text != "second" || st.Queued[1].ImageCount != 1 {
		t.Fatalf("queue in the snapshot: %+v", st.Queued)
	}

	m.SetWorking("s1", false)
	waitUntil(t, "second to go", func() bool { return len(sent()) == 2 })
	if got := sent()[1]; got.text != "second" || got.d.Now {
		t.Fatalf("drained send: %+v", got)
	}
	if st := m.Snapshot("s1"); len(st.Queued) != 1 {
		t.Fatalf("one left: %+v", st.Queued)
	}
	m.SetWorking("s1", false)
	waitUntil(t, "third to go", func() bool { return len(sent()) == 3 })
	if got := sent()[2]; got.text != "third" || len(got.d.Images) != 1 {
		t.Fatalf("third keeps its image: %+v", got)
	}
}

func TestStoppingHoldsTheQueue(t *testing.T) {
	m, sent := queueManager()
	m.SubmitUser("s1", "first", nil)
	m.SubmitUser("s1", "second", nil)
	m.HoldQueue("s1")
	m.SetWorking("s1", false)
	time.Sleep(30 * time.Millisecond)
	if len(sent()) != 1 {
		t.Fatalf("a stopped turn keeps the queue waiting: %+v", sent())
	}
	// Sending again takes the conversation up: the queue goes first.
	if queued, _ := m.SubmitUser("s1", "third", nil); !queued {
		t.Fatal("still behind the queue")
	}
	waitUntil(t, "second to go", func() bool { return len(sent()) == 2 })
	if sent()[1].text != "second" {
		t.Fatalf("order kept: %+v", sent())
	}
}

func TestSendQueuedNowSteersAndTakeQueuedEdits(t *testing.T) {
	m, sent := queueManager()
	m.SubmitUser("s1", "first", nil)
	m.SubmitUser("s1", "a", nil)
	m.SubmitUser("s1", "b", []Image{{MediaType: "image/png", Data: "eA=="}})
	st := m.Snapshot("s1")
	a, b := st.Queued[0].ID, st.Queued[1].ID

	ok, err := m.SendQueuedNow("s1", a)
	if !ok || err != nil {
		t.Fatalf("send now: %v %v", ok, err)
	}
	if got := sent(); len(got) != 2 || got[1].text != "a" || !got[1].d.Now {
		t.Fatalf("sent mid-turn: %+v", got)
	}
	taken, ok := m.TakeQueued("s1", b)
	if !ok || taken.Text != "b" || len(taken.Images) != 1 {
		t.Fatalf("taken back: %+v", taken)
	}
	if len(m.Snapshot("s1").Queued) != 0 {
		t.Fatal("taken messages leave the queue")
	}
	if _, ok := m.TakeQueued("s1", b); ok {
		t.Fatal("already taken")
	}
	m.SubmitUser("s1", "c", nil)
	m.RemoveQueued("s1", m.Snapshot("s1").Queued[0].ID)
	if len(m.Snapshot("s1").Queued) != 0 {
		t.Fatal("removed")
	}
}

func TestRetractTakesBackAnUnansweredMessage(t *testing.T) {
	m, _ := queueManager()
	img := []Image{{MediaType: "image/png", Data: "eA=="}}
	m.SubmitUser("s1", "oops", img)
	id := m.UnansweredUserID("s1")
	if id == "" {
		t.Fatal("only thinking after the message: it can be taken back")
	}
	m.MarkInterrupted("s1")
	taken, ok := m.Retract("s1", id)
	if !ok || taken.Text != "oops" || len(taken.Images) != 1 {
		t.Fatalf("retract: %+v %v", taken, ok)
	}
	st := m.Snapshot("s1")
	if len(st.Items) != 0 || st.CanRetry {
		t.Fatalf("the message, its thinking and the stop card go: %+v", st)
	}

	m.SubmitUser("s1", "real", nil)
	m.AppendAssistant("s1", "a1", "on it")
	if m.UnansweredUserID("s1") != "" {
		t.Fatal("the agent answered: nothing to take back")
	}
}
