package main

import (
	"strings"
	"time"

	"qterm/internal/automations"
	"qterm/internal/control"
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

func automationView(a automations.Automation) map[string]any {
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
		"schedule":     a.Schedule,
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

func (h *controlHost) AutomationsList(caller string, args map[string]any) (any, error) {
	_ = caller
	if h.app.automations == nil {
		return []any{}, nil
	}
	projectID := argString(args, "projectId")
	if err := h.knownProject(projectID); err != nil {
		return nil, err
	}
	list := h.app.automations.List()
	out := make([]map[string]any, 0, len(list))
	for _, a := range list {
		if projectID != "" && a.ProjectID != projectID {
			continue
		}
		out = append(out, automationView(a))
	}
	return out, nil
}

func scheduleFromArgs(args map[string]any) (automations.Schedule, error) {
	cron, _ := args["cron"].(string)
	every, hasEvery := args["everyMinutes"]
	if cron != "" && hasEvery {
		return automations.Schedule{}, control.Fail("Give either everyMinutes or cron, not both.")
	}
	if cron != "" {
		return automations.Schedule{Kind: "cron", Expr: cron}, nil
	}
	if hasEvery {
		mins := 0
		switch v := every.(type) {
		case float64:
			mins = int(v)
		case int:
			mins = v
		default:
			return automations.Schedule{}, control.Fail("everyMinutes has to be a number.")
		}
		return automations.Schedule{Kind: "interval", EveryMinutes: mins}, nil
	}
	return automations.Schedule{}, control.Fail("Need everyMinutes or cron.")
}

// automationSession is where an automation runs: the caller's own session, or a
// fresh one each time. A session someone else runs can't be put on a schedule
// of its own.
func (h *controlHost) automationSession(caller, asked string) (mode, sessionID string, err error) {
	switch strings.ToLower(asked) {
	case automations.SessionFresh:
		return automations.SessionFresh, "", nil
	case "", "this", automations.SessionSame:
	default:
		return "", "", control.Fail(`"session" has to be "this" or "fresh".`)
	}
	if c := h.caller(caller); c.OnOrchestrator() || c.Role == control.RoleWorker {
		return "", "", control.Fail(`This session is run by someone else, so it cannot be scheduled. Use session "fresh".`)
	}
	return automations.SessionSame, caller, nil
}

func (h *controlHost) AutomationsCreate(caller string, args map[string]any) (any, error) {
	if h.app.automations == nil {
		return nil, control.Fail("Automations are not ready.")
	}
	name, _ := args["name"].(string)
	prompt, _ := args["prompt"].(string)
	projectID, _ := args["projectId"].(string)
	if projectID == "" {
		projectID = h.callerProjectID(caller)
	}
	sched, err := scheduleFromArgs(args)
	if err != nil {
		return nil, err
	}
	session, sessionID, err := h.automationSession(caller, argString(args, "session"))
	if err != nil {
		return nil, err
	}
	adapterID := argString(args, "adapterId")
	if me, ok := h.app.sessionMeta(caller); ok && (adapterID == "" || session == automations.SessionSame) {
		adapterID = sessionAdapterID(me.AdapterID, me.AgentCLI)
	}
	if session == automations.SessionSame {
		projectID = h.callerProjectID(caller)
	}
	notify, _ := args["notify"].(string)
	if notify == "" {
		notify = automations.NotifyOnAlert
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
		ms := time.Now().Add(automations.DefaultExpiryDays * 24 * time.Hour).UnixMilli()
		expiresAt = &ms
	}
	a, err := h.app.createAutomation(automations.Input{
		ProjectID: projectID, Name: name, Prompt: prompt, Schedule: sched,
		AdapterID: adapterID, SessionMode: session, SessionID: sessionID, Notify: notify, ExpiresAt: expiresAt,
	}, createdByAgent)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return automationView(a), nil
}

func (h *controlHost) AutomationsUpdate(caller string, args map[string]any) (any, error) {
	if h.app.automations == nil {
		return nil, control.Fail("Automations are not ready.")
	}
	id, _ := args["automationId"].(string)
	id = strings.TrimSpace(id)
	patch := automations.Patch{}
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
		mode, sessionID, err := h.automationSession(caller, session)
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
		sched, err := scheduleFromArgs(args)
		if err != nil {
			return nil, err
		}
		patch.Schedule = &sched
	} else if _, hasEvery := args["everyMinutes"]; hasEvery {
		sched, err := scheduleFromArgs(args)
		if err != nil {
			return nil, err
		}
		patch.Schedule = &sched
	}
	a, err := h.app.automations.Update(id, patch)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return automationView(a), nil
}

func (h *controlHost) AutomationsDelete(caller string, args map[string]any) (any, error) {
	_ = caller
	if h.app.automations == nil {
		return nil, control.Fail("Automations are not ready.")
	}
	id, _ := args["automationId"].(string)
	if err := h.app.automations.Delete(strings.TrimSpace(id)); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true}, nil
}

func (h *controlHost) AutomationsRunNow(caller string, args map[string]any) (any, error) {
	if h.app.automations == nil {
		return nil, control.Fail("Automations are not ready.")
	}
	id, _ := args["automationId"].(string)
	id = strings.TrimSpace(id)
	if a, ok := h.app.automations.Get(id); ok && a.SessionMode == automations.SessionSame && a.SessionID == caller {
		return nil, control.Fail("That automation runs in this session, which is busy with this turn. Do the work now instead.")
	}
	if err := h.app.automations.RunNow(id); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "automationId": id}, nil
}

func (h *controlHost) AutomationsCancel(caller string, args map[string]any) (any, error) {
	_ = caller
	if h.app.automations == nil {
		return nil, control.Fail("Automations are not ready.")
	}
	id, _ := args["automationId"].(string)
	id = strings.TrimSpace(id)
	if err := h.app.automations.CancelRun(id); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "automationId": id, "status": automations.StatusCancelled}, nil
}
