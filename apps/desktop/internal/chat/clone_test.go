package chat

import "testing"

func TestCloneTimeline(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return nil })
	_ = m.Send("src", "hello")
	m.AppendAssistant("src", "a1", "world")
	m.CloneTimeline("src", "dst")
	st := m.Snapshot("dst")
	if len(st.Items) < 2 {
		t.Fatalf("expected cloned items, got %d", len(st.Items))
	}
	var sawUser, sawAssistant bool
	for _, it := range st.Items {
		if it.Kind == "user" && it.Text == "hello" {
			sawUser = true
		}
		if it.Kind == "assistant" && it.Text == "world" {
			sawAssistant = true
		}
	}
	if !sawUser || !sawAssistant {
		t.Fatalf("bad clone: %+v", st.Items)
	}
	if st.PermissionMode != m.PermissionMode("src") || st.Model != m.Model("src") {
		t.Fatalf("expected mode/model copied, got mode=%q model=%q", st.PermissionMode, st.Model)
	}
}
