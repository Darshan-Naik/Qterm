package main

import (
	"context"
	"fmt"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/project"
	"qterm/internal/schedules"
	"qterm/internal/sessionlaunch"
)

// createdBySchedule marks sessions a schedule started for its own runs.
const createdBySchedule = "schedule"

type scheduleHost struct{ app *App }

func (h *scheduleHost) IsBusy(sessionID string) bool {
	return h.app.activity.State(sessionID).Busy()
}

func (h *scheduleHost) OpenSession(sessionID string) bool {
	meta, ok := h.app.sessionMeta(sessionID)
	if !ok {
		return false
	}
	if meta.Archived {
		_, err := h.app.UnarchiveSession(sessionID)
		return err == nil
	}
	return true
}

func (h *scheduleHost) RetireSession(sessionID string) {
	if h.retires(sessionID) {
		_ = h.app.ArchiveSession(sessionID)
	}
}

// retires says whether a session is a schedule's to put away: one it started
// for its runs, unless the user pinned it.
func (h *scheduleHost) retires(sessionID string) bool {
	meta, ok := h.app.sessionMeta(sessionID)
	return ok && !meta.Archived && !meta.Pinned && meta.CreatedBy == createdBySchedule
}

func (h *scheduleHost) StartSession(a schedules.Schedule) (string, error) {
	adapter := a.AdapterID
	if adapter == "" {
		adapter = h.app.DefaultAdapterID()
	}
	// Only a chat says when a run has finished and what it had to say.
	if ad, ok := agentcli.Find(adapter); ok {
		if _, chats := h.app.chatProvider(adapter); !chats {
			return "", fmt.Errorf("%s has no chat, so schedules can’t run on it.", ad.Name())
		}
	}
	dto, err := h.app.createAgentSession(sessionlaunch.Spec{
		ProjectID:  a.ProjectID,
		Name:       a.Name,
		AdapterID:  adapter,
		View:       sessionlaunch.ViewChat,
		CreatedBy:  createdBySchedule,
		ScheduleID: a.ID,
	})
	if err != nil {
		return "", err
	}
	return dto.ID, nil
}

func (h *scheduleHost) IsBot(sessionID string) bool {
	_, ok := h.app.botForOwnSession(sessionID)
	return ok
}

func (h *scheduleHost) Deliver(sessionID, prompt string) error {
	h.app.noteBotPrompt(sessionID)
	return h.app.submitPromptWhenUp(sessionID, prompt)
}

func (h *scheduleHost) WaitTurn(ctx context.Context, sessionID string, since time.Time, timeout time.Duration) (string, error) {
	return h.app.waitTurnEndCtx(ctx, sessionID, since, timeout)
}

func (h *scheduleHost) Interrupt(sessionID string) error {
	return h.app.interruptAgent(sessionID)
}

func (h *scheduleHost) ApplyChoices(sessionID string, c schedules.ChatChoices) {
	h.app.applyChatChoices(sessionID, c.Model, c.Effort, c.PermissionMode)
}

func (h *scheduleHost) Persist(list []schedules.Schedule) {
	if h.app.store == nil {
		return
	}
	meta := make([]config.ScheduleMeta, 0, len(list))
	for _, a := range list {
		meta = append(meta, scheduleToMeta(a))
	}
	_ = h.app.store.Update(func(cfg *config.AppConfig) {
		cfg.Schedules = meta
	})
}

func (h *scheduleHost) EmitChanged() {
	if !h.app.shuttingDown {
		h.app.emit("schedules:changed", nil)
	}
}

func init() { control.ScheduleExpiryDays = schedules.DefaultExpiryDays }

func (a *App) startSchedules() {
	if a.store == nil {
		return
	}
	cfg := a.store.Get()
	initial := make([]schedules.Schedule, 0, len(cfg.Schedules))
	for _, m := range cfg.Schedules {
		initial = append(initial, metaToSchedule(m))
	}
	a.schedules = schedules.NewService(initial, &scheduleHost{app: a})
	a.schedules.Start()
}

func (a *App) stopSchedules() {
	if a.schedules != nil {
		a.schedules.Stop()
	}
}

func metaToSchedule(m config.ScheduleMeta) schedules.Schedule {
	runs := make([]schedules.Run, 0, len(m.Runs))
	for _, r := range m.Runs {
		runs = append(runs, schedules.Run{
			ID: r.ID, ScheduledFor: r.ScheduledFor, StartedAt: r.StartedAt, EndedAt: r.EndedAt,
			Status: r.Status, Trigger: r.Trigger, SessionID: r.SessionID, Summary: r.Summary, Error: r.Error,
		})
	}
	return schedules.Schedule{
		ID: m.ID, ProjectID: m.ProjectID, Name: m.Name, Prompt: m.Prompt,
		Timing:    schedules.Timing(m.Timing),
		AdapterID: m.AdapterID, SessionMode: m.SessionMode, SessionID: m.SessionID, Notify: m.Notify,
		Enabled: m.Enabled, NextRunAt: m.NextRunAt, LastRunAt: m.LastRunAt, ExpiresAt: m.ExpiresAt,
		CreatedAt: m.CreatedAt, CreatedBy: m.CreatedBy, Runs: runs, RunCount: m.RunCount,
		Chat: metaToChoices(m.Chat), ArchivedAt: m.ArchivedAt,
	}
}

func metaToChoices(c *config.ScheduleChat) *schedules.ChatChoices {
	if c == nil {
		return nil
	}
	return &schedules.ChatChoices{Model: c.Model, Effort: c.Effort, PermissionMode: c.PermissionMode}
}

func choicesToMeta(c *schedules.ChatChoices) *config.ScheduleChat {
	if c == nil {
		return nil
	}
	return &config.ScheduleChat{Model: c.Model, Effort: c.Effort, PermissionMode: c.PermissionMode}
}

func scheduleToMeta(a schedules.Schedule) config.ScheduleMeta {
	runs := make([]config.ScheduleRunMeta, 0, len(a.Runs))
	for _, r := range a.Runs {
		runs = append(runs, config.ScheduleRunMeta{
			ID: r.ID, ScheduledFor: r.ScheduledFor, StartedAt: r.StartedAt, EndedAt: r.EndedAt,
			Status: r.Status, Trigger: r.Trigger, SessionID: r.SessionID, Summary: r.Summary, Error: r.Error,
		})
	}
	return config.ScheduleMeta{
		ID: a.ID, ProjectID: a.ProjectID, Name: a.Name, Prompt: a.Prompt,
		Timing:    config.ScheduleTiming(a.Timing),
		AdapterID: a.AdapterID, SessionMode: a.SessionMode, SessionID: a.SessionID, Notify: a.Notify,
		Enabled: a.Enabled, NextRunAt: a.NextRunAt, LastRunAt: a.LastRunAt, ExpiresAt: a.ExpiresAt,
		CreatedAt: a.CreatedAt, CreatedBy: a.CreatedBy, Runs: runs, RunCount: a.RunCount,
		Chat: choicesToMeta(a.Chat), ArchivedAt: a.ArchivedAt,
	}
}

// ListSchedules returns every schedule.
func (a *App) ListSchedules() []schedules.Schedule {
	if a.schedules == nil {
		return nil
	}
	list := a.schedules.List()
	for i := range list {
		runs := a.scheduleExecution(list[i].Target())
		list[i].RunsWith = &runs
	}
	return list
}

// CreateSchedule adds a user-authored schedule.
func (a *App) CreateSchedule(input schedules.Input) (schedules.Schedule, error) {
	return a.createSchedule(input, "")
}

// createSchedule is CreateSchedule for whoever asks, once what it names is
// known to be there.
func (a *App) createSchedule(input schedules.Input, by string) (schedules.Schedule, error) {
	if a.schedules == nil {
		return schedules.Schedule{}, fmt.Errorf("Schedules are not ready.")
	}
	if strings.TrimSpace(input.ProjectID) == "" {
		input.ProjectID = project.HomeID
	}
	if id := strings.TrimSpace(input.ProjectID); id != project.HomeID && a.projects != nil {
		if _, ok := a.projects.Get(id); !ok {
			return schedules.Schedule{}, fmt.Errorf("That project is no longer in the app.")
		}
	}
	if input.SessionID != "" {
		meta, ok := a.sessionMeta(input.SessionID)
		if !ok || meta.Archived || !runsAgent(meta) {
			return schedules.Schedule{}, fmt.Errorf("That session is no longer open.")
		}
	}
	return a.schedules.Create(input, by)
}

// UpdateSchedule patches a schedule.
func (a *App) UpdateSchedule(id string, patch schedules.Patch) (schedules.Schedule, error) {
	if a.schedules == nil {
		return schedules.Schedule{}, fmt.Errorf("Schedules are not ready.")
	}
	return a.schedules.Update(strings.TrimSpace(id), patch)
}

// DeleteSchedule removes a schedule.
func (a *App) DeleteSchedule(id string) error {
	if a.schedules == nil {
		return fmt.Errorf("Schedules are not ready.")
	}
	return a.schedules.Delete(strings.TrimSpace(id))
}

// RunScheduleNow triggers a manual run.
func (a *App) RunScheduleNow(id string) error {
	if a.schedules == nil {
		return fmt.Errorf("Schedules are not ready.")
	}
	return a.schedules.RunNow(strings.TrimSpace(id))
}

// CancelScheduleRun stops an in-flight run for a schedule.
func (a *App) CancelScheduleRun(id string) error {
	if a.schedules == nil {
		return fmt.Errorf("Schedules are not ready.")
	}
	return a.schedules.CancelRun(strings.TrimSpace(id))
}

// PreviewScheduleTiming returns the next run time for a timing being edited.
func (a *App) PreviewScheduleTiming(timing schedules.Timing) schedules.TimingPreview {
	return schedules.PreviewTiming(timing)
}

// SetScheduleArchived archives a schedule (pausing it) or restores it. The
// sessions it started go with it, or they would be left on the list as rows of
// their own; restoring it leaves them in the archive.
func (a *App) SetScheduleArchived(id string, archived bool) (schedules.Schedule, error) {
	schedule, err := a.UpdateSchedule(id, schedules.Patch{Archived: &archived})
	if err != nil || !archived {
		return schedule, err
	}
	host := &scheduleHost{app: a}
	// A run still going in one of them ends as stopped, not as failed.
	if len(schedule.Runs) > 0 && host.retires(schedule.Runs[0].SessionID) && a.schedules.IsRunning(schedule.ID) {
		_ = a.schedules.CancelRun(schedule.ID)
	}
	host.RetireSession(schedule.SessionID)
	for _, run := range schedule.Runs {
		host.RetireSession(run.SessionID)
	}
	if latest, ok := a.schedules.Get(schedule.ID); ok {
		schedule = latest
	}
	return schedule, nil
}

// SetScheduleEnabled pauses or resumes a schedule.
func (a *App) SetScheduleEnabled(id string, enabled bool) (schedules.Schedule, error) {
	return a.UpdateSchedule(id, schedules.Patch{Enabled: &enabled})
}

// scheduleRunIn is the latest run of a schedule in a session, if one
// started its turn.
func (a *App) scheduleRunIn(sessionID string) (schedules.Run, bool) {
	_, run, ok := a.scheduleOf(sessionID)
	return run, ok
}

func (a *App) scheduleOf(sessionID string) (schedules.Schedule, schedules.Run, bool) {
	if a.schedules == nil {
		return schedules.Schedule{}, schedules.Run{}, false
	}
	var bestSched schedules.Schedule
	var bestRun schedules.Run
	var found bool
	var bestActive bool
	for _, item := range a.schedules.List() {
		if len(item.Runs) == 0 || item.Runs[0].SessionID != sessionID {
			continue
		}
		run := item.Runs[0]
		active := run.EndedAt == 0
		if !found || (active && !bestActive) || (active == bestActive && run.StartedAt > bestRun.StartedAt) {
			bestSched, bestRun, found, bestActive = item, run, true, active
		}
	}
	return bestSched, bestRun, found
}
