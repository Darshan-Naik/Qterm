package chat

import (
	"slices"
	"testing"
)

func queueOf(texts ...string) []queuedPrompt {
	out := make([]queuedPrompt, len(texts))
	for i, text := range texts {
		out[i] = queuedPrompt{id: text, text: text, images: []Image{{Data: text}}}
	}
	return out
}

func queueTexts(queue []queuedPrompt) []string {
	out := make([]string, len(queue))
	for i, q := range queue {
		out[i] = q.text
	}
	return out
}

func TestQueueOrder(t *testing.T) {
	got := queueTexts(inOrder(queueOf("a", "b", "c", "d"), []string{"c", "gone", "a", "b"}))
	if !slices.Equal(got, []string{"c", "a", "b", "d"}) {
		t.Fatalf("order: %v", got)
	}
}

func TestQueueGroups(t *testing.T) {
	queue := groupWithPrevious(groupWithPrevious(queueOf("a", "b", "c"), "b"), "c")
	if len(queue) != 1 || queue[0].id != "a" || queue[0].text != "a\n\nb\n\nc" || len(queue[0].images) != 3 || len(queue[0].parts) != 3 {
		t.Fatalf("one prompt: %+v", queue)
	}
	apart := ungroup(queue, "a")
	if !slices.Equal(queueTexts(apart), []string{"a", "b", "c"}) || apart[0].id != "a" || apart[1].id == "b" || len(apart[1].images) != 1 {
		t.Fatalf("apart again: %+v", apart)
	}
	for _, q := range [][]queuedPrompt{queueOf("/clear", "b"), queueOf("b", "/clear")} {
		if got := groupWithPrevious(q, q[1].id); len(got) != 2 {
			t.Fatalf("a command goes alone: %+v", got)
		}
	}
	if got := groupWithPrevious(queueOf("a", "b"), "a"); len(got) != 2 {
		t.Fatalf("nothing before the first: %+v", got)
	}
}

func TestTheClockIsInTheSnapshot(t *testing.T) {
	m := NewManager(func(Event) {}, func(string, string, Delivery) error { return nil })
	if err := m.Send("s", "hi"); err != nil {
		t.Fatal(err)
	}
	st := m.Snapshot("s")
	if st.TurnStartedAt == 0 || st.Newest == nil || st.Items[0].At == 0 {
		t.Fatalf("a chat opened now has nothing to count from: %+v", st)
	}
	at := st.Items[0].At
	m.UpsertItem("s", Item{Kind: "user", ID: st.Items[0].ID, Text: "hi"})
	if m.Snapshot("s").Items[0].At != at {
		t.Fatal("when it was said doesn't change")
	}
	m.SetWorking("s", false)
	if m.Snapshot("s").TurnStartedAt != 0 {
		t.Fatal("the turn is over")
	}
	// A turn the agent begins by itself counts too, without retiming the last message.
	m.SetWorking("s", true)
	if m.Snapshot("s").TurnStartedAt == 0 {
		t.Fatal("no clock for the agent's own turn")
	}
}
