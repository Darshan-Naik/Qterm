package main

import (
	"strings"
	"time"

	"qterm/internal/control"
	"qterm/internal/schedules"
)

func (h *controlHost) callerProjectID(caller string) string {
	if meta, ok := h.app.sessionMeta(caller); ok {
		return meta.ProjectID
	}
	return ""
}

func asString(v any) string {
	s, _ := v.(string)
	return s
}

func asBool(v any) bool {
	b, _ := v.(bool)
	return b
}

func anyInt(v any, fallback int) int {
	switch n := v.(type) {
	case float64:
		return int(n)
	case int:
		return n
	case int64:
		return int(n)
	default:
		return fallback
	}
}

func anyFloat(v any) float64 {
	switch n := v.(type) {
	case float64:
		return n
	case int:
		return float64(n)
	case int64:
		return float64(n)
	default:
		return 0
	}
}

func scheduleView(a schedules.Schedule) map[string]any {
	var expires any
	if a.ExpiresAt != nil {
		expires = time.UnixMilli(*a.ExpiresAt).UTC().Format(time.RFC3339)
	}
	var last any
	if len(a.Runs) > 0 {
		r := a.Runs[0]
		last = map[string]any{
			"status": r.Status, "at": time.UnixMilli(r.StartedAt).UTC().Format(time.RFC3339),
			"summary": r.Summary, "error": r.Error,
		}
	}
	return map[string]any{
		"automationId": a.ID,
		"name":         a.Name,
		"projectId":    a.ProjectID,
		"prompt":       a.Prompt,
		"schedule":     a.Timing,
		"session":      a.SessionMode,
		"sessionId":    a.SessionID,
		"notify":       a.Notify,
		"enabled":      a.Enabled,
		"nextRunAt":    time.UnixMilli(a.NextRunAt).UTC().Format(time.RFC3339),
		"runCount":     a.RunCount,
		"expiresAt":    expires,
		"lastRun":      last,
	}
}

func (h *controlHost) SchedulesList(caller string, args map[string]any) (any, error) {
	_ = caller
	if h.app.schedules == nil {
		return []any{}, nil
	}
	projectID := argString(args, "projectId")
	if err := h.knownProject(projectID); err != nil {
		return nil, err
	}
	list := h.app.schedules.List()
	out := make([]map[string]any, 0, len(list))
	for _, a := range list {
		if projectID != "" && a.ProjectID != projectID {
			continue
		}
		out = append(out, scheduleView(a))
	}
	return out, nil
}

func timingFromArgs(args map[string]any) (schedules.Timing, error) {
	cron, _ := args["cron"].(string)
	every, hasEvery := args["everyMinutes"]
	if cron != "" && hasEvery {
		return schedules.Timing{}, control.Fail("Give either everyMinutes or cron, not both.")
	}
	if cron != "" {
		return schedules.Timing{Kind: "cron", Expr: cron}, nil
	}
	if hasEvery {
		mins := 0
		switch v := every.(type) {
		case float64:
			mins = int(v)
		case int:
			mins = v
		default:
			return schedules.Timing{}, control.Fail("everyMinutes has to be a number.")
		}
		return schedules.Timing{Kind: "interval", EveryMinutes: mins}, nil
	}
	return schedules.Timing{}, control.Fail("Need everyMinutes or cron.")
}

// scheduleSession is where a schedule runs: the caller's own session, or a
// fresh one each time. A session someone else runs can't be put on a schedule
// of its own.
func (h *controlHost) scheduleSession(caller, asked string) (mode, sessionID string, err error) {
	switch strings.ToLower(asked) {
	case schedules.SessionFresh:
		return schedules.SessionFresh, "", nil
	case "", "this", schedules.SessionSame:
	default:
		return "", "", control.Fail(`"session" has to be "this" or "fresh".`)
	}
	if c := h.caller(caller); c.OnOrchestrator() || c.Role == control.RoleWorker {
		return "", "", control.Fail(`This session is run by someone else, so it cannot be scheduled. Use session "fresh".`)
	}
	return schedules.SessionSame, caller, nil
}

func (h *controlHost) SchedulesCreate(caller string, args map[string]any) (any, error) {
	if h.app.schedules == nil {
		return nil, control.Fail("Schedules are not ready.")
	}
	name, _ := args["name"].(string)
	prompt, _ := args["prompt"].(string)
	projectID, _ := args["projectId"].(string)
	if projectID == "" {
		projectID = h.callerProjectID(caller)
	}
	sched, err := timingFromArgs(args)
	if err != nil {
		return nil, err
	}
	session, sessionID, err := h.scheduleSession(caller, argString(args, "session"))
	if err != nil {
		return nil, err
	}
	adapterID := argString(args, "adapterId")
	if me, ok := h.app.sessionMeta(caller); ok && (adapterID == "" || session == schedules.SessionSame) {
		adapterID = sessionAdapterID(me.AdapterID, me.AgentCLI)
	}
	if session == schedules.SessionSame {
		projectID = h.callerProjectID(caller)
	}
	notify, _ := args["notify"].(string)
	if notify == "" {
		notify = schedules.NotifyOnAlert
	}
	var expiresAt *int64
	if days, ok := args["expiresInDays"].(float64); ok {
		if days < 0 {
			return nil, control.Fail("expiresInDays must be 0 (never) or a positive number.")
		}
		if days > 0 {
			ms := time.Now().Add(time.Duration(days * float64(24*time.Hour))).UnixMilli()
			expiresAt = &ms
		}
	} else {
		ms := time.Now().Add(schedules.DefaultExpiryDays * 24 * time.Hour).UnixMilli()
		expiresAt = &ms
	}
	a, err := h.app.createSchedule(schedules.Input{
		ProjectID: projectID, Name: name, Prompt: prompt, Timing: sched,
		AdapterID: adapterID, SessionMode: session, SessionID: sessionID, Notify: notify, ExpiresAt: expiresAt,
	}, createdByAgent)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return scheduleView(a), nil
}

func (h *controlHost) SchedulesUpdate(caller string, args map[string]any) (any, error) {
	if h.app.schedules == nil {
		return nil, control.Fail("Schedules are not ready.")
	}
	id, _ := args["automationId"].(string)
	id = strings.TrimSpace(id)
	patch := schedules.Patch{}
	if name, ok := args["name"].(string); ok {
		patch.Name = &name
	}
	if prompt, ok := args["prompt"].(string); ok {
		patch.Prompt = &prompt
	}
	if notify, ok := args["notify"].(string); ok {
		patch.Notify = &notify
	}
	if session := argString(args, "session"); session != "" {
		mode, sessionID, err := h.scheduleSession(caller, session)
		if err != nil {
			return nil, err
		}
		patch.SessionMode, patch.SessionID = &mode, &sessionID
	}
	if enabled, ok := args["enabled"].(bool); ok {
		patch.Enabled = &enabled
	}
	if days, ok := args["expiresInDays"].(float64); ok {
		if days < 0 {
			return nil, control.Fail("expiresInDays must be 0 (never) or a positive number.")
		}
		patch.ExpiresAtSet = true
		if days > 0 {
			ms := time.Now().Add(time.Duration(days * float64(24*time.Hour))).UnixMilli()
			patch.ExpiresAtVal = &ms
		} else {
			patch.ExpiresAtVal = nil
		}
	}
	if _, hasCron := args["cron"]; hasCron {
		sched, err := timingFromArgs(args)
		if err != nil {
			return nil, err
		}
		patch.Timing = &sched
	} else if _, hasEvery := args["everyMinutes"]; hasEvery {
		sched, err := timingFromArgs(args)
		if err != nil {
			return nil, err
		}
		patch.Timing = &sched
	}
	a, err := h.app.schedules.Update(id, patch)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return scheduleView(a), nil
}

func (h *controlHost) SchedulesDelete(caller string, args map[string]any) (any, error) {
	_ = caller
	if h.app.schedules == nil {
		return nil, control.Fail("Schedules are not ready.")
	}
	id, _ := args["automationId"].(string)
	if err := h.app.schedules.Delete(strings.TrimSpace(id)); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true}, nil
}

func (h *controlHost) SchedulesRunNow(caller string, args map[string]any) (any, error) {
	if h.app.schedules == nil {
		return nil, control.Fail("Schedules are not ready.")
	}
	id, _ := args["automationId"].(string)
	id = strings.TrimSpace(id)
	if a, ok := h.app.schedules.Get(id); ok && a.SessionMode == schedules.SessionSame && a.SessionID == caller {
		return nil, control.Fail("That schedule runs in this session, which is busy with this turn. Do the work now instead.")
	}
	if err := h.app.schedules.RunNow(id); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "automationId": id}, nil
}

func (h *controlHost) SchedulesCancel(caller string, args map[string]any) (any, error) {
	_ = caller
	if h.app.schedules == nil {
		return nil, control.Fail("Schedules are not ready.")
	}
	id, _ := args["automationId"].(string)
	id = strings.TrimSpace(id)
	if err := h.app.schedules.CancelRun(id); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "automationId": id, "status": schedules.StatusCancelled}, nil
}
