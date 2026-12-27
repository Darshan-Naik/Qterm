package chat

import (
	"fmt"
	"sync"
	"testing"
	"time"
)

type eventLog struct {
	mu     sync.Mutex
	events []Event
}

func (l *eventLog) add(ev Event) {
	l.mu.Lock()
	l.events = append(l.events, ev)
	l.mu.Unlock()
}

func (l *eventLog) all() []Event {
	l.mu.Lock()
	defer l.mu.Unlock()
	return append([]Event(nil), l.events...)
}

func TestItemsAddedTogetherGoOutInOrder(t *testing.T) {
	log := &eventLog{}
	m := NewManager(log.add, nil)
	const n = 40
	for i := range n {
		m.UpsertItem("s1", Item{Kind: "notice", ID: fmt.Sprintf("n%02d", i), Text: "x"})
	}
	time.Sleep(3 * flushInterval)
	at := 0
	for _, ev := range log.all() {
		if ev.Type != "item" {
			continue
		}
		if want := fmt.Sprintf("n%02d", at); ev.Item.ID != want {
			t.Fatalf("item %d is %s, want %s", at, ev.Item.ID, want)
		}
		at++
	}
	if at != n {
		t.Fatalf("got %d items, want %d", at, n)
	}
}

func TestMetaLeavesTheTimelineOutAndIsNumbered(t *testing.T) {
	log := &eventLog{}
	m := NewManager(log.add, nil)
	m.UpsertItem("s1", Item{Kind: "assistant", ID: "a", Text: "hi"})
	m.SetContext("s1", 10, 100)
	m.SetSuggestion("s1", "go on")
	m.SetWorking("s1", true)
	var last int64
	metas := 0
	for _, ev := range log.all() {
		if ev.Type == "meta" {
			metas++
			if ev.State.Items != nil {
				t.Fatalf("meta carried items: %+v", ev.State.Items)
			}
		}
		if ev.Type == "meta" || ev.Type == "working" || ev.Type == "state" {
			if ev.Seq <= last {
				t.Fatalf("%s seq %d after %d", ev.Type, ev.Seq, last)
			}
			last = ev.Seq
		}
	}
	if metas != 3 {
		t.Fatalf("got %d meta events, want 3", metas)
	}
	if st := m.Snapshot("s1"); st.Seq <= last || len(st.Items) != 1 {
		t.Fatalf("snapshot: %+v", st)
	}
}

func TestChoiceSwitchesEmitMetaInsteadOfFullState(t *testing.T) {
	log := &eventLog{}
	m := NewManager(log.add, nil)
	m.UpsertItem("s1", Item{Kind: "assistant", ID: "a", Text: "long reply"})
	m.SetPermissionMode("s1", ModeAuto)
	m.SetModel("s1", "opus", []string{"low", "high"})
	m.SetEffort("s1", "high")

	metas := 0
	for _, ev := range log.all() {
		if ev.Type == "state" {
			t.Fatalf("choice switch sent full state event: %+v", ev)
		}
		if ev.Type == "meta" {
			metas++
			if ev.State.Items != nil {
				t.Fatalf("meta carried items: %+v", ev.State.Items)
			}
		}
	}
	if metas != 3 {
		t.Fatalf("got %d meta events, want 3", metas)
	}
}
