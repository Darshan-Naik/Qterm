package chat

import (
	"strings"
	"testing"

	"qterm/internal/sessionhandoff"
)

func kinds(items []Item) string {
	out := make([]string, len(items))
	for i, it := range items {
		out[i] = it.Kind + "=" + it.Text
	}
	return strings.Join(out, " | ")
}

func TestJoinParts(t *testing.T) {
	brief := sessionhandoff.Brief(sessionhandoff.Source{Name: "s", Agent: "One"}, []sessionhandoff.Item{
		{Kind: "user", Text: "first"}, {Kind: "assistant", Text: "reply"},
	}, sessionhandoff.Options{})
	second := []Item{
		{Kind: "user", ID: "u1", UUID: "x", Text: sessionhandoff.WrapInline("One", brief, "go on")},
		{Kind: "assistant", ID: "a1", Text: "done"},
	}
	two := Handoff{AgentID: "two", AgentName: "Two", Model: "Big"}
	cases := []struct {
		name  string
		parts []Part
		want  string
	}{
		{"one part", []Part{{Key: "k", Items: []Item{{Kind: "user", ID: "u", Text: "hi"}}}}, "user=hi"},
		{"both records", []Part{
			{Key: "k1", Items: []Item{{Kind: "user", ID: "u1", UUID: "a", Text: "first"}, {Kind: "assistant", ID: "a1", Text: "full reply"}}},
			{Key: "k2", Agent: two, Items: second},
		}, "user=first | assistant=full reply | notice=Handed off to Two · Big | user=go on | assistant=done"},
		{"earlier record gone", []Part{{Key: "k1"}, {Key: "k2", Agent: two, Items: second}},
			"user=first | assistant=reply | notice=Handed off to Two · Big | user=go on | assistant=done"},
		{"never noted", []Part{{Key: "k2", Agent: two, Items: second}},
			"user=first | assistant=reply | notice=Handed off to Two · Big | user=go on | assistant=done"},
		{"nothing sent yet", []Part{
			{Key: "k1", Items: []Item{{Kind: "user", ID: "u", Text: "first"}}}, {Key: "new", Agent: two},
		}, "user=first | notice=Handed off to Two · Big"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := JoinParts(c.parts)
			if k := kinds(got); k != c.want {
				t.Fatalf("got  %s\nwant %s", k, c.want)
			}
			ids := map[string]bool{}
			for _, it := range got {
				if ids[it.ID] {
					t.Fatalf("two items share the id %s", it.ID)
				}
				ids[it.ID] = true
			}
		})
	}
	joined := JoinParts(cases[1].parts)
	if !joined[0].Earlier || joined[0].UUID != "" || joined[3].Earlier || joined[3].UUID != "x" {
		t.Fatalf("only the current agent's messages can be gone back to: %+v", joined)
	}
}

func TestSwitchAgentKeepsOneDivider(t *testing.T) {
	m := NewManager(nil, nil)
	m.UpsertItem("s", Item{Kind: "user", ID: "u", UUID: "x", Text: "hi"})
	m.SwitchAgent("s", AgentSwitch{To: Handoff{AgentID: "b", AgentName: "B"}, HandsOver: true})
	st := m.SwitchAgent("s", AgentSwitch{To: Handoff{AgentID: "c", AgentName: "C"}, HandsOver: true})
	if k := kinds(st.Items); k != "user=hi | notice=Handed off to C" {
		t.Fatal(k)
	}
	if _, _, ok := m.UserMessage("s", "u"); ok {
		t.Fatal("the new agent can't go back to a message it never had")
	}
}

func TestMergeHistorySkipsAMessageAlreadyShown(t *testing.T) {
	m := NewManager(nil, nil)
	m.UpsertItem("s", Item{Kind: "user", ID: "live", UUID: "x", Text: "hi"})
	st := m.MergeHistory("s", []Item{{Kind: "user", ID: "h0", UUID: "w", Text: "before"}, {Kind: "user", ID: "h1", UUID: "x", Text: "hi"}})
	if k := kinds(st.Items); k != "user=before | user=hi" {
		t.Fatal(k)
	}
}
