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

func (h *controlHost) BrowserOpen(caller string, args map[string]any) (any, error) {
	url, _ := args["url"].(string)
	projectID, _ := args["projectId"].(string)
	if projectID == "" {
		projectID = h.callerProjectID(caller)
	}
	tab, err := h.app.BrowserOpen(projectID, url, false)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{
		"tabId": tab.ID, "url": tab.URL, "title": tab.Title, "projectId": tab.ProjectID,
	}, nil
}

func (h *controlHost) BrowserListTabs(caller string, args map[string]any) (any, error) {
	_ = caller
	projectID, _ := args["projectId"].(string)
	tabs := h.app.BrowserListTabs(projectID)
	out := make([]map[string]any, 0, len(tabs))
	for _, t := range tabs {
		out = append(out, map[string]any{
			"tabId": t.ID, "url": t.URL, "title": t.Title, "projectId": t.ProjectID,
		})
	}
	return out, nil
}

func (h *controlHost) BrowserNavigate(caller string, args map[string]any) (any, error) {
	_ = caller
	tabID, _ := args["tabId"].(string)
	url, _ := args["url"].(string)
	tab, err := h.app.BrowserNavigate(tabID, url)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{
		"tabId": tab.ID, "url": tab.URL, "title": tab.Title, "projectId": tab.ProjectID,
	}, nil
}

func (h *controlHost) BrowserClose(caller string, args map[string]any) (any, error) {
	_ = caller
	tabID, _ := args["tabId"].(string)
	if err := h.app.BrowserClose(tabID); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true}, nil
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
	projectID, _ := args["projectId"].(string)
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
	adapterID, _ := args["adapterId"].(string)
	session, _ := args["session"].(string)
	if session == "" {
		session = automations.SessionSame
	}
	notify, _ := args["notify"].(string)
	if notify == "" {
		notify = automations.NotifyOnAlert
	}
	var expiresAt *int64
	if days, ok := args["expiresInDays"].(float64); ok {
		if days > 0 {
			ms := time.Now().Add(time.Duration(days) * 24 * time.Hour).UnixMilli()
			expiresAt = &ms
		}
	} else {
		ms := time.Now().Add(automations.DefaultExpiryDays * 24 * time.Hour).UnixMilli()
		expiresAt = &ms
	}
	a, err := h.app.automations.Create(automations.Input{
		ProjectID: projectID, Name: name, Prompt: prompt, Schedule: sched,
		AdapterID: adapterID, SessionMode: session, Notify: notify, ExpiresAt: expiresAt,
	}, "agent")
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return automationView(a), nil
}

func (h *controlHost) AutomationsUpdate(caller string, args map[string]any) (any, error) {
	_ = caller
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
	if session, ok := args["session"].(string); ok {
		patch.SessionMode = &session
	}
	if enabled, ok := args["enabled"].(bool); ok {
		patch.Enabled = &enabled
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
	_ = caller
	if h.app.automations == nil {
		return nil, control.Fail("Automations are not ready.")
	}
	id, _ := args["automationId"].(string)
	if err := h.app.automations.RunNow(strings.TrimSpace(id)); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true}, nil
}
