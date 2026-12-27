package chat

import "testing"

func byID(items []Item, id string) (Item, int) {
	for i, it := range items {
		if it.ID == id {
			return it, i
		}
	}
	return Item{}, -1
}

func planCall(id string, input map[string]any) Item {
	return Item{Kind: "tool", ID: id, Name: "mcp__qterm__update_plan", Status: "done", Input: input}
}

func TestEachTurnGetsItsOwnCards(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return nil })
	ask := func(text string) {
		card, ok := NextStepFromCall(map[string]any{"recap": "Done.", "ask": text, "actions": []any{"Yes", map[string]any{"label": "No"}}})
		if !ok || len(card.Actions) != 2 {
			t.Fatalf("card %+v", card)
		}
		m.ShowNextStep("s", card)
	}
	_ = m.Send("s", "first")
	m.ShowPlan("s", []PlanStep{{Content: "a", Status: "in_progress"}})
	m.ShowPlan("s", []PlanStep{{Content: "a", Status: "completed"}})
	ask("Ship?")
	m.SetWorking("s", false)
	_ = m.Send("s", "second")
	m.ShowPlan("s", []PlanStep{{Content: "b", Status: "in_progress"}})
	ask("Tag it?")

	items := m.Snapshot("s").Items
	var plans, asks []string
	lastUser := -1
	for i, it := range items {
		switch it.Kind {
		case "user":
			lastUser = i
		case "plan":
			plans = append(plans, it.Steps[0].Content+":"+it.Steps[0].Status)
		case "nextstep":
			asks = append(asks, it.Text)
		}
	}
	if len(plans) != 2 || plans[0] != "a:completed" || plans[1] != "b:in_progress" {
		t.Fatalf("plans %v", plans)
	}
	if len(asks) != 2 || asks[1] != "Tag it?" {
		t.Fatalf("asks %v", asks)
	}
	if last := items[len(items)-1]; last.Kind != "nextstep" || len(items)-1 < lastUser {
		t.Fatalf("the latest question belongs after the latest message: %+v", items)
	}
}

func TestCardsComeBackWithTheRecord(t *testing.T) {
	m := NewManager(nil, nil)
	failed := planCall("p0", map[string]any{"items": []any{map[string]any{"content": "never", "status": "pending"}}})
	failed.Status = "error"
	helper := planCall("p9", map[string]any{"items": []any{map[string]any{"content": "a helper's", "status": "pending"}}})
	helper.AgentID = "agent-1"
	st := m.MergeHistory("s", []Item{
		{Kind: "user", ID: "u1", Text: "go"},
		failed,
		planCall("p1", map[string]any{"items": []any{
			map[string]any{"content": "one", "status": "in_progress"},
			map[string]any{"content": "two", "status": "pending"},
		}}),
		helper,
		{Kind: "tool", ID: "w1", Name: "mcp__qterm__wrap_up", Status: "done", Input: map[string]any{"recap": "r", "ask": "Go on?"}},
		{Kind: "assistant", ID: "a1", Text: "One is done."},
		{Kind: "user", ID: "u2", Text: "yes"},
		planCall("p2", map[string]any{"advance": true}),
		{Kind: "tool", ID: "x", Name: "mcp__other__wrap_up", Status: "done", Input: map[string]any{"ask": "Not ours"}},
	})
	first, at := byID(st.Items, "plan:u1")
	if at != 3 || len(first.Steps) != 2 || first.Steps[0].Status != "in_progress" {
		t.Fatalf("first plan at %d: %+v", at, first)
	}
	second, at := byID(st.Items, "plan:u2")
	if at < 0 || second.Steps[0].Status != "completed" || second.Steps[1].Status != "in_progress" {
		t.Fatalf("second plan: %+v", second)
	}
	if q, at := byID(st.Items, "nextstep:u1"); at < 0 || q.Text != "Go on?" || q.Summary != "r" {
		t.Fatalf("question: %+v", q)
	}
	if _, at := byID(st.Items, "nextstep:u2"); at >= 0 {
		t.Fatal("another server's tool is just a tool")
	}
}

func TestAnAgentsOwnTaskListIsShownAsItGoes(t *testing.T) {
	m := NewManager(nil, func(string, string, Delivery) error { return nil })
	_ = m.Send("s", "go")
	call := Item{Kind: "tool", ID: "t1", Name: "TodoWrite", Status: "running", Input: map[string]any{
		"todos": []any{map[string]any{"content": "one", "status": "in_progress"}},
	}}
	m.UpsertItem("s", call)
	call.Status = "done"
	m.UpsertItem("s", call)
	plans := 0
	for _, it := range m.Snapshot("s").Items {
		if it.Kind == "plan" {
			plans++
		}
	}
	if plans != 1 {
		t.Fatalf("want one checklist, got %d", plans)
	}
}
