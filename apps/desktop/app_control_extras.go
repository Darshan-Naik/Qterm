package main

import (
	"fmt"
	"strings"
	"time"

	"qterm/internal/config"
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
	stamp := func(ms int64) string { return time.UnixMilli(ms).UTC().Format(time.RFC3339) }
	var expires, last any
	if a.ExpiresAt != nil {
		expires = stamp(*a.ExpiresAt)
	}
	if len(a.Runs) > 0 {
		r := a.Runs[0]
		last = map[string]any{"status": r.Status, "at": stamp(r.StartedAt), "summary": r.Summary, "error": r.Error}
	}
	var timing any = a.Timing
	if a.Timing.Kind == schedules.KindOnce {
		timing = map[string]any{"kind": a.Timing.Kind, "at": stamp(a.Timing.At)}
	}
	return map[string]any{
		"scheduleId": a.ID,
		"name":       a.Name,
		"projectId":  a.ProjectID,
		"prompt":     a.Prompt,
		"schedule":   timing,
		"session":    a.SessionMode,
		"sessionId":  a.SessionID,
		"notify":     a.Notify,
		"enabled":    a.Enabled,
		"nextRunAt":  stamp(a.NextRunAt),
		"runCount":   a.RunCount,
		"expiresAt":  expires,
		"lastRun":    last,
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

// timingFromArgs is when to run, by whichever of the three ways to say it was
// used; nil for none.
func timingFromArgs(args map[string]any) (*schedules.Timing, error) {
	cron, at := argString(args, "cron"), argString(args, "at")
	every := args["everyMinutes"]
	given := 0
	for _, is := range []bool{cron != "", at != "", every != nil} {
		if is {
			given++
		}
	}
	switch {
	case given == 0:
		return nil, nil
	case given > 1:
		return nil, control.Fail("Give only one of everyMinutes, cron and at.")
	case cron != "":
		return &schedules.Timing{Kind: schedules.KindCron, Expr: cron}, nil
	case at != "":
		moment, ok := schedules.ParseMoment(at, time.Local)
		if !ok {
			return nil, control.Fail(`"at" has to be an ISO 8601 date and time.`)
		}
		return &schedules.Timing{Kind: schedules.KindOnce, At: moment.UnixMilli()}, nil
	}
	switch every.(type) {
	case float64, int:
		return &schedules.Timing{Kind: schedules.KindInterval, EveryMinutes: anyInt(every, 0)}, nil
	}
	return nil, control.Fail("everyMinutes has to be a number.")
}

// expiryFromArgs is when a schedule stops by itself. Nil with ok is never.
func expiryFromArgs(args map[string]any) (at *int64, ok bool, err error) {
	days, ok := args["expiresInDays"].(float64)
	switch {
	case !ok:
		return nil, false, nil
	case days < 0:
		return nil, false, control.Fail("expiresInDays must be 0 (never) or a positive number.")
	case days == 0:
		return nil, true, nil
	}
	return inDays(days), true, nil
}

func inDays(days float64) *int64 {
	ms := time.Now().Add(time.Duration(days * float64(24*time.Hour))).UnixMilli()
	return &ms
}

// scheduleSession is where a schedule runs: a session it continues in, the
// caller's own unless another is named, or a fresh one each time (no id). A
// session someone else runs can't be put on a schedule of its own.
func (h *controlHost) scheduleSession(caller, asked string) (config.SessionMeta, error) {
	id := asked
	switch strings.ToLower(asked) {
	case schedules.SessionFresh:
		return config.SessionMeta{}, nil
	case "", "this", schedules.SessionSame:
		id = caller
	}
	meta, ok := h.app.sessionMeta(id)
	if !ok || meta.Archived || !runsAgent(meta) {
		return config.SessionMeta{}, control.Fail(fmt.Sprintf(`No session %q. "session" is "this", "fresh" or an id from list_sessions.`, asked))
	}
	switch c := h.caller(id); {
	case c.OnOrchestrator() || c.Role == control.RoleWorker:
		return config.SessionMeta{}, control.Fail(`That session is run by someone else, so it cannot be scheduled. Use session "fresh".`)
	case c.Role == control.RoleBot && id != caller:
		return config.SessionMeta{}, control.Fail("That is a bot's own conversation. Ask the bot with ask_bot instead.")
	}
	return meta, nil
}

func (h *controlHost) SchedulesCreate(caller string, args map[string]any) (any, error) {
	if h.app.schedules == nil {
		return nil, control.Fail("Schedules are not ready.")
	}
	timing, err := timingFromArgs(args)
	if err != nil {
		return nil, err
	}
	if timing == nil {
		return nil, control.Fail("Say when: everyMinutes, cron or at.")
	}
	in := schedules.Input{
		Name: argString(args, "name"), Prompt: argString(args, "prompt"), Timing: *timing,
		SessionMode: schedules.SessionFresh, Notify: argString(args, "notify"),
	}
	target, err := h.scheduleSession(caller, argString(args, "session"))
	if err != nil {
		return nil, err
	}
	if target.ID != "" {
		in.SessionMode, in.SessionID = schedules.SessionSame, target.ID
		in.ProjectID = normProjectID(target.ProjectID)
		in.AdapterID = sessionAdapterID(target.AdapterID, target.AgentCLI)
	} else {
		me, _ := h.app.sessionMeta(caller)
		if in.ProjectID = argString(args, "projectId"); in.ProjectID == "" {
			in.ProjectID = normProjectID(me.ProjectID)
		} else if err := h.knownProject(in.ProjectID); err != nil {
			return nil, err
		}
		reqAgent := argString(args, "adapterId")
		if reqAgent == "" {
			reqAgent = argString(args, "agent")
		}
		if in.AdapterID, err = h.spawnAdapterID(reqAgent, me); err != nil {
			return nil, err
		}
	}
	expiry, given, err := expiryFromArgs(args)
	if err != nil {
		return nil, err
	}
	if !given {
		expiry = inDays(schedules.DefaultExpiryDays)
	}
	in.ExpiresAt = expiry
	a, err := h.app.createSchedule(in, createdByAgent)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return scheduleView(a), nil
}

func (h *controlHost) SchedulesUpdate(caller string, args map[string]any) (any, error) {
	if h.app.schedules == nil {
		return nil, control.Fail("Schedules are not ready.")
	}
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
	switch session := strings.ToLower(argString(args, "session")); session {
	case "":
	case "this", schedules.SessionSame, schedules.SessionFresh:
		target, err := h.scheduleSession(caller, session)
		if err != nil {
			return nil, err
		}
		mode := schedules.SessionFresh
		if target.ID != "" {
			mode = schedules.SessionSame
		}
		patch.SessionMode, patch.SessionID = &mode, &target.ID
	default:
		return nil, control.Fail(`"session" has to be "this" or "fresh".`)
	}
	if enabled, ok := args["enabled"].(bool); ok {
		patch.Enabled = &enabled
	}
	var err error
	if patch.ExpiresAtVal, patch.ExpiresAtSet, err = expiryFromArgs(args); err != nil {
		return nil, err
	}
	if patch.Timing, err = timingFromArgs(args); err != nil {
		return nil, err
	}
	a, err := h.app.schedules.Update(argString(args, "scheduleId"), patch)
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
	id := argString(args, "scheduleId")
	if err := h.app.schedules.Delete(id); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "scheduleId": id}, nil
}

func (h *controlHost) SchedulesRunNow(caller string, args map[string]any) (any, error) {
	if h.app.schedules == nil {
		return nil, control.Fail("Schedules are not ready.")
	}
	id := argString(args, "scheduleId")
	if a, ok := h.app.schedules.Get(id); ok && a.SessionMode == schedules.SessionSame && a.SessionID == caller {
		return nil, control.Fail("That schedule runs in this session, which is busy with this turn. Do the work now instead.")
	}
	if err := h.app.schedules.RunNow(id); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "scheduleId": id}, nil
}

func (h *controlHost) SchedulesCancel(caller string, args map[string]any) (any, error) {
	_ = caller
	if h.app.schedules == nil {
		return nil, control.Fail("Schedules are not ready.")
	}
	id := argString(args, "scheduleId")
	if err := h.app.schedules.CancelRun(id); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "scheduleId": id, "status": schedules.StatusCancelled}, nil
}
