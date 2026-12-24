package main

import (
	"context"
	"fmt"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/automations"
	"qterm/internal/config"
	"qterm/internal/notch"
	"qterm/internal/sessionlaunch"
)

type automationHost struct{ app *App }

func (h *automationHost) IsBusy(sessionID string) bool {
	return h.app.activity.State(sessionID).Busy()
}

func (h *automationHost) IsAlive(sessionID string) bool {
	if h.app.pty == nil || sessionID == "" {
		return false
	}
	_, ok := h.app.pty.Get(sessionID)
	return ok
}

func (h *automationHost) StartSession(a automations.Automation) (string, error) {
	adapter := a.AdapterID
	if adapter == "" {
		adapter = h.app.DefaultAdapterID()
	}
	// Only a chat says when a run has finished and what it had to say.
	if ad, ok := agentcli.Find(adapter); ok {
		if _, chats := h.app.chatProvider(adapter); !chats {
			return "", fmt.Errorf("%s has no chat, so automations can’t run on it.", ad.Name())
		}
	}
	dto, err := h.app.createAgentSession(sessionlaunch.Spec{
		ProjectID:    a.ProjectID,
		Name:         a.Name,
		AdapterID:    adapter,
		View:         sessionlaunch.ViewChat,
		CreatedBy:    "automation",
		AutomationID: a.ID,
	})
	if err != nil {
		return "", err
	}
	return dto.ID, nil
}

func (h *automationHost) Deliver(sessionID, prompt string) error {
	return h.app.submitPromptWhenUp(sessionID, prompt)
}

func (h *automationHost) WaitTurn(ctx context.Context, sessionID string, since time.Time, timeout time.Duration) (string, error) {
	return h.app.waitTurnEndCtx(ctx, sessionID, since, timeout)
}

func (h *automationHost) Interrupt(sessionID string) error {
	return h.app.interruptAgent(sessionID)
}

func (h *automationHost) ApplyChoices(sessionID string, c automations.ChatChoices) {
	h.app.applyChatChoices(sessionID, c.Model, c.Effort, c.PermissionMode)
}

func (h *automationHost) Notify(a automations.Automation, title, body string) {
	h.app.announce(announcement{
		tag: "automation-" + a.ID, kind: notch.KindDone,
		title: title, body: body, sessionID: a.SessionID, reply: true,
	})
	// Clicking the notification focuses the session; a run never steals focus.
}

func (h *automationHost) Persist(list []automations.Automation) {
	if h.app.store == nil {
		return
	}
	meta := make([]config.AutomationMeta, 0, len(list))
	for _, a := range list {
		meta = append(meta, automationToMeta(a))
	}
	_ = h.app.store.Update(func(cfg *config.AppConfig) {
		cfg.Automations = meta
	})
}

func (h *automationHost) EmitChanged() {
	if !h.app.shuttingDown {
		h.app.emit("automations:changed", nil)
	}
}

func (a *App) startAutomations() {
	if a.store == nil {
		return
	}
	cfg := a.store.Get()
	initial := make([]automations.Automation, 0, len(cfg.Automations))
	for _, m := range cfg.Automations {
		initial = append(initial, metaToAutomation(m))
	}
	a.automations = automations.NewService(initial, &automationHost{app: a})
	a.automations.Start()
}

func (a *App) stopAutomations() {
	if a.automations != nil {
		a.automations.Stop()
	}
}

func metaToAutomation(m config.AutomationMeta) automations.Automation {
	runs := make([]automations.Run, 0, len(m.Runs))
	for _, r := range m.Runs {
		runs = append(runs, automations.Run{
			ID: r.ID, ScheduledFor: r.ScheduledFor, StartedAt: r.StartedAt, EndedAt: r.EndedAt,
			Status: r.Status, Trigger: r.Trigger, SessionID: r.SessionID, Summary: r.Summary, Error: r.Error,
		})
	}
	return automations.Automation{
		ID: m.ID, ProjectID: m.ProjectID, Name: m.Name, Prompt: m.Prompt,
		Schedule: automations.Schedule{Kind: m.Schedule.Kind, EveryMinutes: m.Schedule.EveryMinutes, Expr: m.Schedule.Expr},
		AdapterID: m.AdapterID, SessionMode: m.SessionMode, SessionID: m.SessionID, Notify: m.Notify,
		Enabled: m.Enabled, NextRunAt: m.NextRunAt, LastRunAt: m.LastRunAt, ExpiresAt: m.ExpiresAt,
		CreatedAt: m.CreatedAt, CreatedBy: m.CreatedBy, Runs: runs, RunCount: m.RunCount,
		Chat: metaToChoices(m.Chat), ArchivedAt: m.ArchivedAt,
	}
}

func metaToChoices(c *config.AutomationChat) *automations.ChatChoices {
	if c == nil {
		return nil
	}
	return &automations.ChatChoices{Model: c.Model, Effort: c.Effort, PermissionMode: c.PermissionMode}
}

func choicesToMeta(c *automations.ChatChoices) *config.AutomationChat {
	if c == nil {
		return nil
	}
	return &config.AutomationChat{Model: c.Model, Effort: c.Effort, PermissionMode: c.PermissionMode}
}

func automationToMeta(a automations.Automation) config.AutomationMeta {
	runs := make([]config.AutomationRunMeta, 0, len(a.Runs))
	for _, r := range a.Runs {
		runs = append(runs, config.AutomationRunMeta{
			ID: r.ID, ScheduledFor: r.ScheduledFor, StartedAt: r.StartedAt, EndedAt: r.EndedAt,
			Status: r.Status, Trigger: r.Trigger, SessionID: r.SessionID, Summary: r.Summary, Error: r.Error,
		})
	}
	return config.AutomationMeta{
		ID: a.ID, ProjectID: a.ProjectID, Name: a.Name, Prompt: a.Prompt,
		Schedule: config.AutomationSchedule{Kind: a.Schedule.Kind, EveryMinutes: a.Schedule.EveryMinutes, Expr: a.Schedule.Expr},
		AdapterID: a.AdapterID, SessionMode: a.SessionMode, SessionID: a.SessionID, Notify: a.Notify,
		Enabled: a.Enabled, NextRunAt: a.NextRunAt, LastRunAt: a.LastRunAt, ExpiresAt: a.ExpiresAt,
		CreatedAt: a.CreatedAt, CreatedBy: a.CreatedBy, Runs: runs, RunCount: a.RunCount,
		Chat: choicesToMeta(a.Chat), ArchivedAt: a.ArchivedAt,
	}
}

// ListAutomations returns all scheduled automations.
func (a *App) ListAutomations() []automations.Automation {
	if a.automations == nil {
		return nil
	}
	return a.automations.List()
}

// CreateAutomation adds a user-authored automation.
func (a *App) CreateAutomation(input automations.Input) (automations.Automation, error) {
	if a.automations == nil {
		return automations.Automation{}, fmt.Errorf("Automations are not ready.")
	}
	return a.automations.Create(input, "")
}

// UpdateAutomation patches an automation.
func (a *App) UpdateAutomation(id string, patch automations.Patch) (automations.Automation, error) {
	if a.automations == nil {
		return automations.Automation{}, fmt.Errorf("Automations are not ready.")
	}
	return a.automations.Update(strings.TrimSpace(id), patch)
}

// DeleteAutomation removes an automation.
func (a *App) DeleteAutomation(id string) error {
	if a.automations == nil {
		return fmt.Errorf("Automations are not ready.")
	}
	return a.automations.Delete(strings.TrimSpace(id))
}

// RunAutomationNow triggers a manual run.
func (a *App) RunAutomationNow(id string) error {
	if a.automations == nil {
		return fmt.Errorf("Automations are not ready.")
	}
	return a.automations.RunNow(strings.TrimSpace(id))
}

// CancelAutomationRun stops an in-flight run for an automation.
func (a *App) CancelAutomationRun(id string) error {
	if a.automations == nil {
		return fmt.Errorf("Automations are not ready.")
	}
	return a.automations.CancelRun(strings.TrimSpace(id))
}

// PreviewAutomationSchedule returns the next run time for a schedule draft.
func (a *App) PreviewAutomationSchedule(schedule automations.Schedule) automations.SchedulePreview {
	return automations.PreviewSchedule(schedule)
}

// SetAutomationArchived archives an automation (pausing it) or restores it.
func (a *App) SetAutomationArchived(id string, archived bool) (automations.Automation, error) {
	return a.UpdateAutomation(id, automations.Patch{Archived: &archived})
}

// SetAutomationEnabled pauses or resumes an automation.
func (a *App) SetAutomationEnabled(id string, enabled bool) (automations.Automation, error) {
	return a.UpdateAutomation(id, automations.Patch{Enabled: &enabled})
}

// automationRunIn is the latest run of an automation in a session, if one
// started its turn.
func (a *App) automationRunIn(sessionID string) (automations.Run, bool) {
	_, run, ok := a.automationOf(sessionID)
	return run, ok
}

func (a *App) automationOf(sessionID string) (automations.Automation, automations.Run, bool) {
	if a.automations == nil {
		return automations.Automation{}, automations.Run{}, false
	}
	for _, item := range a.automations.List() {
		if len(item.Runs) > 0 && item.Runs[0].SessionID == sessionID {
			return item, item.Runs[0], true
		}
	}
	return automations.Automation{}, automations.Run{}, false
}

// quietTurn reports a turn that isn't news when it ends: a scheduled run of an
// automation that isn't meant to announce every one. One that stops to ask
// still gets through, and the run history has the result.
func (a *App) quietTurn(sessionID string) bool {
	item, run, ok := a.automationOf(sessionID)
	return ok && run.Status == automations.StatusRunning && item.Notify != automations.NotifyAlways
}
