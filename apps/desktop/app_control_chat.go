package main

import (
	"fmt"

	"qterm/internal/chat"
	"qterm/internal/control"
)

func (h *controlHost) UpdatePlan(caller string, args map[string]any) (any, error) {
	itemsRaw := args["items"]
	if itemsRaw == nil {
		itemsRaw = args["todos"]
	}
	if steps, ok := chat.ParsePlanSteps(itemsRaw); ok {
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
			h.app.chat.ShowPlan(caller, steps)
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
	next := chat.AdvancePlan(cur)
	h.app.sessionPlans[caller] = next
	h.app.planMu.Unlock()

	if h.app.chat != nil {
		h.app.chat.ShowPlan(caller, next)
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
	if argString(args, "recap") == "" {
		return nil, control.Fail(`"recap" is required.`)
	}
	card, ok := chat.NextStepFromCall(args)
	if !ok {
		return nil, control.Fail(`"ask" is required: the question the box puts to the user.`)
	}
	if h.app.chat != nil {
		h.app.chat.ShowNextStep(caller, card)
	}
	return "Shown in the next-step box. Write your closing message now, in full, as the last thing you say this turn. The box asks your question, so do not ask it again.", nil
}
