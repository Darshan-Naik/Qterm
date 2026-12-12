package main

import (
	"fmt"
	"strings"
	"time"

	"qterm/internal/automations"
	"qterm/internal/browser"
	"qterm/internal/control"
)

func (h *controlHost) callerProjectID(caller string) string {
	if meta, ok := h.app.sessionMeta(caller); ok {
		return meta.ProjectID
	}
	return ""
}

// Browser tools act only on tabs of the caller's own project. A tab belongs
// to the project it was opened for (browser.ProjectOf).

func (h *controlHost) browserProject(caller string, requested string) (string, error) {
	own := h.callerProjectID(caller)
	if requested = strings.TrimSpace(requested); requested != "" && normProjectID(requested) != normProjectID(own) {
		return "", control.Fail("Browser tabs can only be opened in your own project.")
	}
	return own, nil
}

func (h *controlHost) scopedTab(caller string, args map[string]any) (string, error) {
	tabID, _ := args["tabId"].(string)
	tabID = strings.TrimSpace(tabID)
	if tabID == "" {
		return "", control.Fail("Need a tab id.")
	}
	if h.app.browser == nil {
		return "", control.Fail(fmt.Sprintf("No browser tab %q. Use browser_list_tabs to see the open ones.", tabID))
	}
	if _, ok := h.app.browser.Get(tabID); !ok || normProjectID(h.app.browser.ProjectOf(tabID)) != normProjectID(h.callerProjectID(caller)) {
		return "", control.Fail(fmt.Sprintf("No browser tab %q. Use browser_list_tabs to see the open ones.", tabID))
	}
	return tabID, nil
}

func tabView(t browser.Tab) map[string]any {
	return map[string]any{
		"tabId": t.ID, "url": t.URL, "title": t.Title, "projectId": t.ProjectID, "inApp": t.InApp,
	}
}

func (h *controlHost) BrowserOpen(caller string, args map[string]any) (any, error) {
	url, _ := args["url"].(string)
	requested, _ := args["projectId"].(string)
	projectID, err := h.browserProject(caller, requested)
	if err != nil {
		return nil, err
	}
	tab, err := h.app.BrowserOpen(projectID, url, false)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return tabView(tab), nil
}

func (h *controlHost) BrowserListTabs(caller string, args map[string]any) (any, error) {
	_ = args
	own := normProjectID(h.callerProjectID(caller))
	tabs := h.app.BrowserListTabs("")
	out := make([]map[string]any, 0, len(tabs))
	for _, t := range tabs {
		if normProjectID(t.ProjectID) != own {
			continue
		}
		out = append(out, tabView(t))
	}
	return out, nil
}

func (h *controlHost) BrowserNavigate(caller string, args map[string]any) (any, error) {
	tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	url, _ := args["url"].(string)
	tab, err := h.app.BrowserNavigate(tabID, url)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return tabView(tab), nil
}

func (h *controlHost) BrowserClose(caller string, args map[string]any) (any, error) {
	tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	if err := h.app.BrowserClose(tabID); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true}, nil
}

func (h *controlHost) BrowserSnapshot(caller string, args map[string]any) (any, error) {
	tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	maxNodes := anyInt(args["maxNodes"], 0)
	maxText := anyInt(args["maxText"], 0)
	out, err := h.app.BrowserSnapshot(tabID, maxNodes, maxText)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return out, nil
}

func (h *controlHost) BrowserAct(caller string, args map[string]any) (any, error) {
	tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	kind, _ := args["kind"].(string)
	req := browser.ActRequest{
		Kind:     kind,
		Ref:      asString(args["ref"]),
		Selector: asString(args["selector"]),
		Text:     asString(args["text"]),
		Key:      asString(args["key"]),
		DeltaX:   anyFloat(args["deltaX"]),
		DeltaY:   anyFloat(args["deltaY"]),
		Clear:    asBool(args["clear"]),
	}
	out, err := h.app.BrowserAct(tabID, req)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return out, nil
}

func (h *controlHost) BrowserAnnotate(caller string, args map[string]any) (any, error) {
	tabID, err := h.scopedTab(caller, args)
	if err != nil {
		return nil, err
	}
	req := browser.AnnotateRequest{
		Ref:      asString(args["ref"]),
		Selector: asString(args["selector"]),
		Label:    asString(args["label"]),
		Color:    asString(args["color"]),
		Clear:    asBool(args["clear"]),
	}
	out, err := h.app.BrowserAnnotate(tabID, req)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return out, nil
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
