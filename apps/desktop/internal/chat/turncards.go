package chat

import (
	"fmt"
	"strings"
)

// Two of the agent's calls are shown as something other than a step: the plan
// it keeps as a checklist, and the question it ends a turn on. Each belongs to
// the turn it was made in, so a later turn gets a card of its own instead of
// changing one far up the conversation. Agents record the calls but not the
// cards, so a conversation read back has them made again from the calls.

const (
	maxPlanSteps   = 20
	maxNextActions = 3

	planCard     = "plan"
	nextStepCard = "nextstep"
)

// turnCardID names a card for the turn the given user message is the last of.
func turnCardID(kind, userID string) string { return kind + ":" + userID }

func lastUserID(items []Item) string {
	for i := len(items) - 1; i >= 0; i-- {
		if items[i].Kind == "user" {
			return items[i].ID
		}
	}
	return ""
}

func newPlanCard(id string, steps []PlanStep) Item {
	return Item{Kind: planCard, ID: id, Name: "Tasks", Status: planStatus(steps), Steps: steps}
}

// ShowPlan shows the agent's plan as it now stands in the turn under way.
func (m *Manager) ShowPlan(sessionID string, steps []PlanStep) {
	m.showTurnCard(sessionID, newPlanCard("", steps))
}

// ShowNextStep shows the question the agent ends this turn on.
func (m *Manager) ShowNextStep(sessionID string, card Item) {
	m.showTurnCard(sessionID, card)
}

func (m *Manager) showTurnCard(sessionID string, card Item) {
	if sessionID == "" {
		return
	}
	m.mu.Lock()
	c := m.get(sessionID)
	card.ID = turnCardID(card.Kind, lastUserID(c.items))
	m.putItemLocked(c, card)
	m.mu.Unlock()
	m.scheduleFlush()
}

func (m *Manager) putItemLocked(c *chat, it Item) {
	if i, ok := c.index[it.ID]; ok {
		c.items[i] = it
	} else {
		c.index[it.ID] = len(c.items)
		c.items = append(c.items, it)
	}
	m.markDirty(c.sessionID, it)
}

// showOwnPlanLocked keeps the checklist in step with an agent's own task list,
// which it sends whole with each call. The app's plan tool shows its plan
// itself, as it is called.
func (m *Manager) showOwnPlanLocked(c *chat, call Item) {
	if call.Kind != "tool" || call.AgentID != "" || call.Status == "error" || !isPlanTool(call.Name) {
		return
	}
	if steps, ok := PlanFromCall(nil, call.Input); ok {
		m.putItemLocked(c, newPlanCard(turnCardID(planCard, lastUserID(c.items)), steps))
	}
}

// withTurnCards is a conversation as an agent recorded it, with the cards its
// calls stood for put back beside them.
func withTurnCards(items []Item) []Item {
	out := make([]Item, 0, len(items))
	at := map[string]int{}
	turn := ""
	// Carried across turns: a later one can move on a plan an earlier one set.
	var plan []PlanStep
	put := func(card Item) {
		if i, ok := at[card.ID]; ok {
			out[i] = card
			return
		}
		at[card.ID] = len(out)
		out = append(out, card)
	}
	for _, it := range items {
		out = append(out, it)
		switch {
		case it.Kind == "user":
			turn = it.ID
		case it.Kind == planCard:
			plan = it.Steps
		case it.Kind != "tool" || it.AgentID != "" || it.Status == "error":
		case isPlanTool(it.Name) || isAppTool(it.Name, "update_plan"):
			if next, ok := PlanFromCall(plan, it.Input); ok {
				plan = next
				put(newPlanCard(turnCardID(planCard, turn), plan))
			}
		case isAppTool(it.Name, "wrap_up"):
			if card, ok := NextStepFromCall(it.Input); ok {
				card.ID = turnCardID(nextStepCard, turn)
				put(card)
			}
		}
	}
	return out
}

// isAppTool matches one of the app's own tools as an agent names it, with its
// server in front ("mcp__qterm__wrap_up").
func isAppTool(name, tool string) bool {
	server, ok := strings.CutSuffix(name, "__"+tool)
	return ok && strings.Contains(server, "qterm")
}

// PlanFromCall is the plan after one more call: a list replaces it, `advance`
// moves it on. ok is false when the call leaves no plan to show.
func PlanFromCall(plan []PlanStep, input any) (steps []PlanStep, ok bool) {
	args, _ := input.(map[string]any)
	for _, key := range []string{"items", "todos", "steps", "plan"} {
		if listed, isList := ParsePlanSteps(args[key]); isList {
			return listed, len(listed) > 0
		}
	}
	if advance, _ := args["advance"].(bool); advance && len(plan) > 0 {
		return AdvancePlan(plan), true
	}
	return nil, false
}

// ParsePlanSteps reads a list of steps as a call hands it over; ok is false
// when it isn't a list.
func ParsePlanSteps(raw any) (steps []PlanStep, ok bool) {
	list, ok := raw.([]any)
	if !ok {
		return nil, false
	}
	steps = make([]PlanStep, 0, len(list))
	for _, entry := range list {
		m, _ := entry.(map[string]any)
		content := firstText(m, "content", "step", "title")
		if content == "" {
			continue
		}
		status, _ := m["status"].(string)
		steps = append(steps, PlanStep{
			ID:      fmt.Sprintf("step-%d", len(steps)+1),
			Content: content,
			Status:  normalizePlanStatus(status),
		})
		if len(steps) >= maxPlanSteps {
			break
		}
	}
	return steps, true
}

func normalizePlanStatus(raw string) string {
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

// AdvancePlan finishes the step in progress and starts the next one waiting.
func AdvancePlan(steps []PlanStep) []PlanStep {
	next := append([]PlanStep(nil), steps...)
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

// NextStepFromCall is the box a wrap-up call asks for; ok is false when it
// asks nothing.
func NextStepFromCall(input any) (card Item, ok bool) {
	args, _ := input.(map[string]any)
	ask := firstText(args, "ask")
	if ask == "" {
		return Item{}, false
	}
	card = Item{Kind: nextStepCard, Name: "Next step", Summary: firstText(args, "recap"), Text: ask}
	list, _ := args["actions"].([]any)
	for _, entry := range list {
		label, _ := entry.(string)
		if m, isMap := entry.(map[string]any); isMap {
			label = firstText(m, "label")
		}
		if label = strings.TrimSpace(label); label == "" {
			continue
		}
		card.Actions = append(card.Actions, RecoveryAction{ID: fmt.Sprintf("action-%d", len(card.Actions)+1), Label: label})
		if len(card.Actions) >= maxNextActions {
			break
		}
	}
	return card, true
}

func firstText(m map[string]any, keys ...string) string {
	for _, k := range keys {
		if s, ok := m[k].(string); ok && strings.TrimSpace(s) != "" {
			return strings.TrimSpace(s)
		}
	}
	return ""
}
