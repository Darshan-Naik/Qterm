package chat

import (
	"fmt"
	"strings"
)

// UpsertShellCard adds or updates a runnable shell card in the timeline.
// When id is empty, reuses the latest shell card with the same command, or creates one.
func (m *Manager) UpsertShellCard(sessionID, id, command, language, status string) string {
	if sessionID == "" || command == "" {
		return ""
	}
	if language == "" {
		language = "shell"
	}
	if status == "" {
		status = "pending"
	}
	m.mu.Lock()
	c := m.get(sessionID)
	if id == "" {
		for i := len(c.items) - 1; i >= 0; i-- {
			it := c.items[i]
			if it.Kind == "shell" && it.Code == command {
				id = it.ID
				break
			}
		}
	}
	if id == "" {
		id = "shell-" + shortID()
	}
	it := Item{
		Kind:     "shell",
		ID:       id,
		Name:     "Shell",
		Summary:  firstLine(command),
		Code:     command,
		Language: language,
		Status:   status,
	}
	if i, ok := c.index[id]; ok {
		c.items[i] = it
	} else {
		c.index[id] = len(c.items)
		c.items = append(c.items, it)
	}
	m.markDirty(sessionID, it)
	m.mu.Unlock()
	m.scheduleFlush()
	return id
}

// UpsertMermaidCard adds a diagram card on the main timeline.
func (m *Manager) UpsertMermaidCard(sessionID, id, source string) {
	if sessionID == "" || strings.TrimSpace(source) == "" {
		return
	}
	if id == "" {
		id = "mermaid-" + shortID()
	}
	it := Item{
		Kind:     "mermaid",
		ID:       id,
		Name:     "Diagram",
		Code:     source,
		Language: "mermaid",
		Status:   "done",
	}
	m.mu.Lock()
	c := m.get(sessionID)
	if i, ok := c.index[id]; ok {
		c.items[i] = it
	} else {
		c.index[id] = len(c.items)
		c.items = append(c.items, it)
	}
	m.markDirty(sessionID, it)
	m.mu.Unlock()
	m.scheduleFlush()
}

func (m *Manager) ensureThinkingLocked(c *chat) {
	// One thinking card per turn: reopen the same id instead of stacking bubbles.
	if c.thinkID != "" {
		if i, ok := c.index[c.thinkID]; ok {
			it := c.items[i]
			if it.Status != "running" {
				it.Status = "running"
				it.Streaming = true
				it.Text = "Thinking…"
				c.items[i] = it
				m.markDirty(c.sessionID, it)
			}
			return
		}
	}
	c.thinkID = "think-" + shortID()
	it := Item{Kind: "thinking", ID: c.thinkID, Text: "Thinking…", Status: "running", Streaming: true}
	c.index[c.thinkID] = len(c.items)
	c.items = append(c.items, it)
	m.markDirty(c.sessionID, it)
}

func (m *Manager) finishThinkingLocked(c *chat) {
	if c.thinkID == "" {
		return
	}
	if i, ok := c.index[c.thinkID]; ok {
		it := c.items[i]
		if it.Status == "running" {
			it.Status = "done"
			it.Streaming = false
			if it.Text == "Thinking…" {
				it.Text = "Thought"
			}
			c.items[i] = it
			m.markDirty(c.sessionID, it)
		}
	}
	// Keep thinkID so the next thinking phase reuses this card.
}

func (m *Manager) upsertToolLocked(c *chat, name, summary, status string) {
	id := c.toolID
	if id == "" || status == "running" {
		// New running tool gets a fresh card; completed tools update the latest matching name when possible.
		if status == "running" {
			id = "tool-" + shortID()
			c.toolID = id
		} else if id == "" {
			id = "tool-" + shortID()
		}
	}
	it := Item{
		Kind:      "tool",
		ID:        id,
		Name:      displayToolName(name),
		Summary:   summary,
		Status:    status,
		Streaming: status == "running",
	}
	if i, ok := c.index[id]; ok {
		prev := c.items[i]
		if it.Name == "" {
			it.Name = prev.Name
		}
		if it.Summary == "" {
			it.Summary = prev.Summary
		}
		c.items[i] = it
	} else {
		c.index[id] = len(c.items)
		c.items = append(c.items, it)
	}
	m.markDirty(c.sessionID, it)
	if status != "running" {
		c.toolID = ""
	}
}

func (m *Manager) finishRunningToolsLocked(c *chat) {
	for i := range c.items {
		it := c.items[i]
		if it.Kind == "tool" && it.Status == "running" {
			it.Status = "done"
			it.Streaming = false
			c.items[i] = it
			m.markDirty(c.sessionID, it)
		}
	}
	c.toolID = ""
}

func (m *Manager) upsertPermissionLocked(c *chat, tool, summary string) {
	id := c.permID
	if id == "" {
		id = "perm-" + shortID()
		c.permID = id
	}
	text := "Agent needs your approval"
	if tool != "" {
		text = displayToolName(tool) + " needs approval"
	}
	it := Item{
		Kind:      "permission",
		ID:        id,
		Name:      displayToolName(tool),
		Summary:   summary,
		Text:      text,
		Status:    "pending",
		Streaming: true,
	}
	if i, ok := c.index[id]; ok {
		c.items[i] = it
	} else {
		c.index[id] = len(c.items)
		c.items = append(c.items, it)
	}
	m.markDirty(c.sessionID, it)
}

func (m *Manager) upsertPlanLocked(c *chat, steps []PlanStep) {
	id := c.planID
	if id == "" {
		id = "plan-" + shortID()
		c.planID = id
	}
	it := Item{
		Kind:   "plan",
		ID:     id,
		Name:   "Tasks",
		Status: planStatus(steps),
		Steps:  steps,
	}
	if i, ok := c.index[id]; ok {
		c.items[i] = it
	} else {
		c.index[id] = len(c.items)
		c.items = append(c.items, it)
	}
	m.markDirty(c.sessionID, it)
}

func (m *Manager) upsertRecoveryLocked(c *chat, title, detail string) Item {
	id := "recover-" + shortID()
	it := Item{
		Kind:    "recovery",
		ID:      id,
		Name:    title,
		Text:    detail,
		Status:  "pending",
		Actions: DefaultRecoveryActions(),
	}
	c.index[id] = len(c.items)
	c.items = append(c.items, it)
	m.markDirty(c.sessionID, it)
	return it
}

func (m *Manager) upsertNextStepLocked(c *chat, summary string) {
	step := strings.TrimSpace(summary)
	if step == "" {
		// Prefer the first incomplete plan step when the hook did not send a wrap-up line.
		if c.planID != "" {
			if i, ok := c.index[c.planID]; ok {
				for _, s := range c.items[i].Steps {
					st := strings.ToLower(s.Status)
					if st != "completed" && st != "done" && st != "cancelled" && st != "canceled" {
						step = s.Content
						break
					}
				}
			}
		}
	}
	if step == "" {
		return
	}
	c.nextStep = step
	id := "next-" + shortID()
	it := Item{Kind: "nextstep", ID: id, Name: "Next", Text: step, Status: "pending"}
	c.index[id] = len(c.items)
	c.items = append(c.items, it)
	m.markDirty(c.sessionID, it)
}

func permissionNotice(mode string) string {
	switch mode {
	case ModeAcceptEdits:
		return "Permission changed to auto-edit"
	case ModePlan:
		return "Permission changed to plan only"
	case ModeAuto:
		return "Permission changed to auto"
	case ModeFullAccess:
		return "Permission changed to full access"
	default:
		return "Permission changed to ask first"
	}
}

func effortDisplayName(effort string) string {
	switch strings.ToLower(strings.TrimSpace(effort)) {
	case "xhigh":
		return "extra high"
	default:
		return strings.ToLower(strings.TrimSpace(effort))
	}
}

func modelNotice(label, effort string) string {
	name := strings.TrimSpace(label)
	if name == "" {
		name = "default"
	}
	eff := effortDisplayName(effort)
	if eff != "" {
		lower := strings.ToLower(name)
		if !strings.HasSuffix(lower, " "+eff) && !strings.Contains(lower, "("+eff+")") {
			name += " " + eff
		}
	}
	return "Model changed to " + name
}

func effortNotice(effort string) string {
	eff := effortDisplayName(effort)
	if eff == "" {
		eff = "default"
	}
	return "Effort changed to " + eff
}

func displayToolName(name string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		return "Tool"
	}
	return name
}

func isPlanTool(name string) bool {
	s := strings.ToLower(strings.TrimSpace(name))
	s = strings.ReplaceAll(s, "_", "")
	s = strings.ReplaceAll(s, "-", "")
	s = strings.ReplaceAll(s, " ", "")
	switch s {
	case "todowrite", "updatetodos", "writetodos", "updatesteps", "updateplan":
		return true
	}
	return false
}

func planStatus(steps []PlanStep) string {
	if len(steps) == 0 {
		return "pending"
	}
	settled := 0
	active := false
	for _, s := range steps {
		switch strings.ToLower(strings.TrimSpace(s.Status)) {
		case "completed", "done", "skipped", "cancelled", "canceled", "failed", "error":
			settled++
		case "in_progress", "in-progress", "running", "active":
			active = true
		}
	}
	if settled == len(steps) {
		return "done"
	}
	if active {
		return "running"
	}
	return "pending"
}

func planStepsFromPayload(v any) []PlanStep {
	list, ok := v.([]map[string]any)
	if !ok {
		if anyList, ok := v.([]any); ok {
			list = make([]map[string]any, 0, len(anyList))
			for _, e := range anyList {
				if m, ok := e.(map[string]any); ok {
					list = append(list, m)
				}
			}
		} else {
			return nil
		}
	}
	out := make([]PlanStep, 0, len(list))
	for i, m := range list {
		content, _ := m["content"].(string)
		if content == "" {
			continue
		}
		id, _ := m["id"].(string)
		if id == "" {
			id = fmt.Sprintf("step-%d", i+1)
		}
		status, _ := m["status"].(string)
		out = append(out, PlanStep{ID: id, Content: content, Status: status})
	}
	return out
}
