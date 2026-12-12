package main

import (
	"fmt"
	"strings"

	"qterm/internal/chat"
	"qterm/internal/control"
)

const (
	maxPlanSteps    = 20
	maxWrapActions  = 3
)

func parseControlPlanSteps(raw any) ([]chat.PlanStep, bool) {
	list, ok := raw.([]any)
	if !ok {
		return nil, false
	}
	steps := make([]chat.PlanStep, 0, len(list))
	for _, entry := range list {
		m, _ := entry.(map[string]any)
		if m == nil {
			continue
		}
		var content string
		for _, k := range []string{"content", "step", "title"} {
			if s, ok := m[k].(string); ok && strings.TrimSpace(s) != "" {
				content = strings.TrimSpace(s)
				break
			}
		}
		if content == "" {
			continue
		}
		status := normalizeControlPlanStatus(asString(m["status"]))
		steps = append(steps, chat.PlanStep{
			ID:      fmt.Sprintf("step-%d", len(steps)+1),
			Content: content,
			Status:  status,
		})
		if len(steps) >= maxPlanSteps {
			break
		}
	}
	return steps, true
}

func normalizeControlPlanStatus(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "completed", "done":
		return "completed"
	case "in_progress", "in-progress", "running", "active":
		return "in_progress"
	case "cancelled", "canceled", "skipped":
		return "cancelled"
	default:
		return "pending"
	}
}

func advanceControlPlan(steps []chat.PlanStep) []chat.PlanStep {
	next := make([]chat.PlanStep, len(steps))
	copy(next, steps)
	cur := -1
	for i, s := range next {
		if s.Status == "in_progress" {
			cur = i
			break
		}
	}
	if cur >= 0 {
		next[cur].Status = "completed"
	}
	for i := cur + 1; i < len(next); i++ {
		if next[i].Status == "pending" {
			next[i].Status = "in_progress"
			break
		}
	}
	return next
}

func (h *controlHost) UpdatePlan(caller string, args map[string]any) (any, error) {
	itemsRaw := args["items"]
	if itemsRaw == nil {
		itemsRaw = args["todos"]
	}
	if steps, ok := parseControlPlanSteps(itemsRaw); ok {
		if len(steps) == 0 {
			return nil, control.Fail("A plan needs at least one step.")
		}
		h.app.planMu.Lock()
		if h.app.sessionPlans == nil {
			h.app.sessionPlans = map[string][]chat.PlanStep{}
		}
		h.app.sessionPlans[caller] = steps
		h.app.planMu.Unlock()

		if h.app.chat != nil {
			h.app.chat.UpsertItem(caller, chat.Item{
				Kind:  "plan",
				ID:    "plan-" + caller,
				Steps: steps,
			})
		}
		word := "steps"
		if len(steps) == 1 {
			word = "step"
		}
		return fmt.Sprintf("Plan shown (%d %s).", len(steps), word), nil
	}

	if !asBool(args["advance"]) {
		return nil, control.Fail("Pass `items` to set the plan, or `advance: true`.")
	}

	h.app.planMu.Lock()
	cur := h.app.sessionPlans[caller]
	if len(cur) == 0 {
		h.app.planMu.Unlock()
		return nil, control.Fail("There is no plan to advance. Send `items` with the whole plan first.")
	}
	next := advanceControlPlan(cur)
	h.app.sessionPlans[caller] = next
	h.app.planMu.Unlock()

	if h.app.chat != nil {
		h.app.chat.UpsertItem(caller, chat.Item{
			Kind:  "plan",
			ID:    "plan-" + caller,
			Steps: next,
		})
	}
	done := 0
	var active string
	for _, s := range next {
		if s.Status == "completed" {
			done++
		} else if s.Status == "in_progress" && active == "" {
			active = s.Content
		}
	}
	if active != "" {
		return fmt.Sprintf("%d of %d done. Now: %s", done, len(next), active), nil
	}
	return fmt.Sprintf("%d of %d done. Nothing left in the plan.", done, len(next)), nil
}

func (h *controlHost) WrapUp(caller string, args map[string]any) (any, error) {
	recap := argString(args, "recap")
	ask := argString(args, "ask")
	if recap == "" {
		return nil, control.Fail(`"recap" is required.`)
	}
	if ask == "" {
		return nil, control.Fail(`"ask" is required: the question the box puts to the user.`)
	}
	var actions []chat.RecoveryAction
	if rawList, ok := args["actions"].([]any); ok {
		for _, entry := range rawList {
			var label string
			switch v := entry.(type) {
			case string:
				label = strings.TrimSpace(v)
			case map[string]any:
				label = strings.TrimSpace(asString(v["label"]))
			}
			if label == "" {
				continue
			}
			actions = append(actions, chat.RecoveryAction{
				ID:    fmt.Sprintf("action-%d", len(actions)+1),
				Label: label,
			})
			if len(actions) >= maxWrapActions {
				break
			}
		}
	}
	if h.app.chat != nil {
		h.app.chat.UpsertItem(caller, chat.Item{
			Kind:    "nextstep",
			ID:      "nextstep-" + caller,
			Name:    "Next step",
			Summary: recap,
			Text:    ask,
			Actions: actions,
		})
	}
	return "Shown in the next-step box. Write your closing message now, in full, as the last thing you say this turn. The box asks your question, so do not ask it again.", nil
}
