package browser

import (
	"encoding/json"
	"fmt"
	"testing"
	"time"
)

func TestHiddenSinceTellsEachAgentOnce(t *testing.T) {
	page, hidden, ms := "p1", false, 0
	s := &stubSurface{answer: func(string) json.RawMessage {
		return json.RawMessage(fmt.Sprintf(`{"page":%q,"hidden":%v,"hiddenMs":%d}`, page, hidden, ms))
	}}
	m := NewManager(nil, nil)
	m.SetSurface(s)
	tab, err := m.Open("p", "about:blank", true)
	if err != nil {
		t.Fatal(err)
	}
	wants := func(what, agent string, now bool, was time.Duration) {
		t.Helper()
		if gotNow, gotWas := m.HiddenSince(tab.ID, agent); gotNow != now || gotWas != was {
			t.Fatalf("%s: got %v %v, want %v %v", what, gotNow, gotWas, now, was)
		}
	}
	ms = 9000
	wants("before it came is not its concern", "a", false, 0)
	wants("nothing since", "a", false, 0)
	ms += 40
	wants("too short to matter", "a", false, 0)
	ms += 2500
	wants("in the background since", "a", false, 2500*time.Millisecond)
	wants("told already", "a", false, 0)
	wants("another agent has not been", "b", false, 0)
	hidden = true
	wants("hidden now", "a", true, 0)
	page, hidden, ms = "p2", false, 700
	wants("a new page counts from its start", "a", false, 700*time.Millisecond)

	if v := m.VisibleTabs(m.List(nil)); !v[tab.ID] {
		t.Fatalf("visible: %v", v)
	}
	s.answer = func(string) json.RawMessage { return json.RawMessage("null") }
	if v := m.VisibleTabs(m.List(nil)); len(v) != 0 {
		t.Fatalf("one that can't say is left out: %v", v)
	}
	wants("nor is it warned of", "a", false, 0)
}

func TestAgentsTabIsHeldUntilItCloses(t *testing.T) {
	s := &stubSurface{}
	m := NewManager(nil, nil)
	m.SetSurface(s)
	tab, _ := m.Open("p", "https://example.com", true)
	m.AgentUsing(tab.ID, Visitor{Agent: "a"})
	if !s.held[tab.ID] {
		t.Fatal("awake while it is used")
	}
	if err := m.Close(tab.ID); err != nil {
		t.Fatal(err)
	}
	if s.held[tab.ID] {
		t.Fatal("let go with the tab")
	}
}
