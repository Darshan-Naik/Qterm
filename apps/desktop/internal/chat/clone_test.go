package chat

import "testing"

func TestCloneTimeline(t *testing.T) {
	m := NewManager(nil, func(string, string) error { return nil })
	_ = m.Send("src", "hello")
	m.AppendAssistant("src", "a1", "world")
	m.CloneTimeline("src", "dst")
	st := m.Snapshot("dst")
	if len(st.Items) != 2 {
		t.Fatalf("expected 2 items, got %d", len(st.Items))
	}
	if st.Items[0].Text != "hello" || st.Items[1].Text != "world" {
		t.Fatalf("bad clone: %+v", st.Items)
	}
}
