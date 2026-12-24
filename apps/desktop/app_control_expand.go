package main

import (
	"context"
	"fmt"
	"os/exec"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"qterm/internal/activity"
	"qterm/internal/bots"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/git"
	"qterm/internal/project"
)

func argString(args map[string]any, key string) string {
	v, _ := args[key].(string)
	return strings.TrimSpace(v)
}

func argBool(args map[string]any, key string, def bool) bool {
	v, ok := args[key].(bool)
	if !ok {
		return def
	}
	return v
}

func argFloat(args map[string]any, key string) (float64, bool) {
	v, ok := args[key].(float64)
	return v, ok
}

func (h *controlHost) resolveProjectID(caller, projectID string) string {
	projectID = strings.TrimSpace(projectID)
	if projectID != "" {
		return projectID
	}
	return h.callerProjectID(caller)
}

func (h *controlHost) projectPath(projectID string) (string, error) {
	projectID = strings.TrimSpace(projectID)
	if projectID == "" || projectID == project.HomeID {
		return "", control.Fail("Pick a project (not Home) for worktrees.")
	}
	p, ok := h.app.projects.Get(projectID)
	if !ok || strings.TrimSpace(p.Path) == "" {
		return "", control.Fail("Project not found.")
	}
	return p.Path, nil
}

func (h *controlHost) projectMeta(projectID string) (config.ProjectMeta, bool) {
	if h.app.projects == nil {
		return config.ProjectMeta{}, false
	}
	return h.app.projects.Get(projectID)
}

func (h *controlHost) sessionExists(sessionID string) bool {
	_, ok := h.app.sessionMeta(sessionID)
	return ok
}

func (h *controlHost) botIDForCaller(caller string) string {
	for _, b := range h.app.ListBots() {
		if b.SessionID == caller {
			return b.ID
		}
	}
	return ""
}

func (h *controlHost) GetSessionStatus(caller string, args map[string]any) (any, error) {
	_ = caller
	sid := argString(args, "sessionId")
	if sid == "" {
		return nil, control.Fail("Need a session id.")
	}
	if !h.sessionExists(sid) {
		return nil, control.Fail("Session not found.")
	}
	view := h.viewOfSessionID(sid)
	return map[string]any{
		"sessionId": sid,
		"name":      view.Name,
		"projectId": view.ProjectID,
		"status":    view.Status,
	}, nil
}

func (h *controlHost) viewOfSessionID(sessionID string) control.SessionView {
	meta, ok := h.app.sessionMeta(sessionID)
	if !ok {
		return control.SessionView{
			SessionID: sessionID,
			Status:    h.SessionStatus(sessionID),
		}
	}
	return h.viewOf(SessionDTO{
		ID: meta.ID, Name: meta.Name, ProjectID: meta.ProjectID,
		AdapterID: meta.AdapterID, ParentSessionID: meta.ParentSessionID,
		CreatedBy: meta.CreatedBy,
	})
}

func (h *controlHost) FollowSession(caller string, args map[string]any) (any, error) {
	sid := argString(args, "sessionId")
	if sid == "" {
		return nil, control.Fail("Need a session id.")
	}
	if !h.sessionExists(sid) {
		return nil, control.Fail("Session not found.")
	}
	// A bot's follow lets it steer the session, so it goes through the same
	// checks as bot_follow_session.
	if c := h.caller(caller); c.Role == control.RoleBot {
		return h.BotFollowSession(caller, map[string]any{"sessionId": sid})
	}
	if h.app.follows != nil {
		h.app.follows.Follow(caller, sid)
	}
	view := h.viewOfSessionID(sid)
	return map[string]any{
		"ok": true, "sessionId": sid, "name": view.Name, "status": view.Status,
	}, nil
}

func (h *controlHost) UnfollowSession(caller string, args map[string]any) (any, error) {
	sid := argString(args, "sessionId")
	if sid == "" {
		return nil, control.Fail("Need a session id.")
	}
	if h.app.follows != nil {
		h.app.follows.Unfollow(caller, sid)
	}
	if botID := h.botIDForCaller(caller); botID != "" {
		_ = h.app.RemoveBotFollowedSession(botID, sid)
	}
	return map[string]any{"ok": true, "sessionId": sid}, nil
}

func (h *controlHost) ListFollowed(caller string, args map[string]any) (any, error) {
	_ = args
	ids := map[string]struct{}{}
	if h.app.follows != nil {
		for _, id := range h.app.follows.List(caller) {
			ids[id] = struct{}{}
		}
	}
	if botID := h.botIDForCaller(caller); botID != "" {
		for _, b := range h.app.ListBots() {
			if b.ID != botID {
				continue
			}
			for _, id := range b.FollowedSessionIDs {
				ids[id] = struct{}{}
			}
		}
	}
	ordered := make([]string, 0, len(ids))
	for id := range ids {
		ordered = append(ordered, id)
	}
	sort.Strings(ordered)
	out := make([]map[string]any, 0, len(ordered))
	for _, id := range ordered {
		view := h.viewOfSessionID(id)
		out = append(out, map[string]any{
			"sessionId": id,
			"name":      view.Name,
			"projectId": view.ProjectID,
			"status":    view.Status,
		})
	}
	return out, nil
}

func (h *controlHost) WaitSession(caller string, args map[string]any) (any, error) {
	_ = caller
	sid := argString(args, "sessionId")
	if sid == "" {
		return nil, control.Fail("Need a session id.")
	}
	until := argString(args, "until")
	timeout := 30 * time.Second
	if ms, ok := argFloat(args, "timeoutMs"); ok && ms > 0 {
		timeout = time.Duration(ms) * time.Millisecond
	}
	baseline := h.SessionStatus(sid)
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	state, ok := h.app.activity.Wait(ctx, sid, func(s activity.State) bool {
		return control.StatusReached(controlStatus(s), baseline, until)
	})
	status := controlStatus(state)
	return map[string]any{
		"ok": ok, "timedOut": !ok, "sessionId": sid, "status": status, "until": until,
	}, nil
}

func (h *controlHost) ReadSessionOutput(caller string, args map[string]any) (any, error) {
	_ = caller
	sid := argString(args, "sessionId")
	if sid == "" {
		return nil, control.Fail("Need a session id.")
	}
	maxChars := 4000
	if n, ok := argFloat(args, "maxChars"); ok && n > 0 {
		maxChars = int(n)
		if maxChars > 20000 {
			maxChars = 20000
		}
	}
	// A chat has no terminal to read: the conversation itself, as text.
	if meta, ok := h.app.sessionMeta(sid); ok && h.app.chatRouted(sid) {
		before := -1
		if n, ok := argFloat(args, "before"); ok && n >= 0 {
			before = int(n)
		}
		text, start := h.app.chatTranscript(meta, maxChars, before)
		return map[string]any{
			"sessionId": sid, "text": text, "start": start, "truncated": start > 0, "maxChars": maxChars,
		}, nil
	}
	text, seq := h.app.sessionOutputTail(sid, maxChars)
	return map[string]any{
		"sessionId": sid, "text": text, "seq": seq, "maxChars": maxChars,
	}, nil
}

func (h *controlHost) ListWorktrees(caller string, args map[string]any) (any, error) {
	projectID := h.resolveProjectID(caller, argString(args, "projectId"))
	path, err := h.projectPath(projectID)
	if err != nil {
		return nil, err
	}
	trees := h.app.ListGitWorktrees(path)
	out := make([]map[string]any, 0, len(trees))
	for _, wt := range trees {
		out = append(out, map[string]any{
			"path": wt.Path, "branch": wt.Branch, "main": wt.Main,
			"bare": wt.Bare, "locked": wt.Locked,
		})
	}
	return map[string]any{"projectId": projectID, "worktrees": out}, nil
}

func (h *controlHost) SuggestWorktree(caller string, args map[string]any) (any, error) {
	projectID := h.resolveProjectID(caller, argString(args, "projectId"))
	path, err := h.projectPath(projectID)
	if err != nil {
		return nil, err
	}
	sug := h.app.SuggestGitWorktree(path)
	return map[string]any{
		"projectId": projectID, "path": sug.Path, "branch": sug.Branch,
		"baseBranch": sug.BaseBranch, "unavailableBranches": sug.UnavailableBranches,
	}, nil
}

func (h *controlHost) CreateWorktree(caller string, args map[string]any) (any, error) {
	projectID := h.resolveProjectID(caller, argString(args, "projectId"))
	path, err := h.projectPath(projectID)
	if err != nil {
		return nil, err
	}
	meta, _ := h.projectMeta(projectID)
	branch := argString(args, "branch")
	rel := argString(args, "path")
	commitish := argString(args, "commitish")
	runSetup := argBool(args, "runSetup", true)

	opts := git.WorktreeAddOptions{
		Path:        rel,
		NewBranch:   branch,
		Commitish:   commitish,
		Shared:      meta.WorktreeShared,
		SetupScript: "",
	}
	if runSetup {
		opts.SetupScript = meta.WorktreeSetup
	}
	if opts.NewBranch == "" && opts.Path == "" {
		sug := git.SuggestWorktree(path)
		opts.NewBranch = sug.Branch
		opts.Path = sug.Path
	}
	res := h.app.GitCreateWorktree(path, opts)
	if !res.OK {
		msg := strings.TrimSpace(res.Stderr)
		if msg == "" {
			msg = "Could not create worktree."
		}
		return nil, control.Fail(msg)
	}
	if res.Setup != "" && res.Path != "" {
		go runWorktreeSetup(res.Path, res.Setup)
	}
	if botID := h.botIDForCaller(caller); botID != "" && res.Path != "" {
		h.app.noteWorktreeMade(res.Path)
		_ = h.app.AddBotWorktree(botID, res.Path)
	}
	return map[string]any{
		"ok": true, "projectId": projectID, "path": res.Path, "branch": res.Branch,
		"copied": res.Copied, "linked": res.Linked, "setupCommand": res.Setup,
	}, nil
}

// runWorktreeSetup runs the project's setup script inside the new worktree,
// never in the app's own working directory.
func runWorktreeSetup(dir, cmd string) {
	cmd = strings.TrimSpace(cmd)
	if cmd == "" || strings.TrimSpace(dir) == "" {
		return
	}
	c := exec.Command("bash", "-lc", cmd)
	c.Dir = dir
	_ = c.Run()
}

func (h *controlHost) RemoveWorktree(caller string, args map[string]any) (any, error) {
	projectID := h.resolveProjectID(caller, argString(args, "projectId"))
	path, err := h.projectPath(projectID)
	if err != nil {
		return nil, err
	}
	wtPath := argString(args, "path")
	if wtPath == "" {
		return nil, control.Fail("Need a worktree path.")
	}
	if meta, ok := h.app.sessionMeta(caller); ok && sessionContainsPath(realPath(wtPath), realPath(meta.Cwd)) {
		return nil, control.Fail("You are running inside that worktree. Ask from a session outside it.")
	}
	// Never forced: uncommitted or untracked work keeps the worktree, and
	// nothing in it is stopped.
	if res := h.app.RemoveWorktree(path, wtPath, WorktreeRemoveChoice{}); !res.OK {
		msg := res.Error
		if res.CleanupFailed {
			msg = "The cleanup script failed: " + msg
		}
		return nil, control.Fail(msg + " The worktree was left in place.")
	}
	if botID := h.botIDForCaller(caller); botID != "" {
		_ = h.app.RemoveBotWorktree(botID, wtPath)
	}
	return map[string]any{"ok": true, "path": wtPath}, nil
}

func botView(b config.BotMeta) map[string]any {
	return map[string]any{
		"botId": b.ID, "name": b.Name, "purpose": b.Purpose,
		"adapterId": b.AdapterID, "sessionId": b.SessionID, "color": b.Color,
		"followedSessionIds": b.FollowedSessionIDs, "worktreeIds": b.WorktreeIDs,
	}
}

func jobView(j config.BotJobMeta) map[string]any {
	return map[string]any{
		"jobId": j.ID, "botId": j.BotID, "title": j.Title, "brief": j.Brief,
		"projectId": j.ProjectID, "sessionId": j.SessionID, "status": j.Status,
		"question": j.Question, "result": j.Result,
	}
}

func (h *controlHost) ListBots(caller string, args map[string]any) (any, error) {
	_ = caller
	_ = args
	list := h.app.ListBots()
	out := make([]map[string]any, 0, len(list))
	for _, b := range list {
		out = append(out, botView(b))
	}
	return out, nil
}

func (h *controlHost) ListBotJobs(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), argString(args, "botId"))
	if err != nil {
		return nil, err
	}
	botID := bot.ID
	list := h.app.ListBotJobs()
	out := make([]map[string]any, 0, len(list))
	for _, j := range list {
		if botID != "" && j.BotID != botID {
			continue
		}
		out = append(out, jobView(j))
	}
	return out, nil
}

func (h *controlHost) AttachBotJob(caller string, args map[string]any) (any, error) {
	cfg := h.app.store.Get()
	bot, err := callerBot(cfg, h.caller(caller), argString(args, "botId"))
	if err != nil {
		return nil, err
	}
	sessionID := argString(args, "sessionId")
	if sessionID == "" {
		return nil, control.Fail("Need a session id.")
	}
	if err := botMayAttach(cfg, bot, sessionID); err != nil {
		return nil, err
	}
	projectID := argString(args, "projectId")
	if projectID == "" {
		if meta, ok := h.app.sessionMeta(sessionID); ok {
			projectID = meta.ProjectID
		} else {
			projectID = h.callerProjectID(caller)
		}
	}
	job, err := h.app.AttachBotJob(
		bot.ID,
		argString(args, "title"),
		argString(args, "brief"),
		projectID,
		sessionID,
	)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	// Workers report as jobs rather than followed user sessions.
	_ = h.app.RemoveBotFollowedSession(bot.ID, sessionID)
	if h.app.follows != nil {
		h.app.follows.Unfollow(caller, sessionID)
	}
	return jobView(job), nil
}

func (h *controlHost) UpdateBotJob(caller string, args map[string]any) (any, error) {
	cfg := h.app.store.Get()
	bot, err := callerBot(cfg, h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	jobID := argString(args, "jobId")
	if jobID == "" {
		return nil, control.Fail("Need a job id.")
	}
	if _, err := jobOfBot(cfg, bot, jobID); err != nil {
		return nil, err
	}
	var status, question, result *string
	if v, ok := args["status"].(string); ok {
		s := strings.TrimSpace(v)
		status = &s
	}
	if v, ok := args["question"].(string); ok {
		s := v
		question = &s
	}
	if v, ok := args["result"].(string); ok {
		s := v
		result = &s
	}
	job, err := h.app.UpdateBotJob(jobID, status, question, result)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return jobView(job), nil
}

func (h *controlHost) BotFollowSession(caller string, args map[string]any) (any, error) {
	cfg := h.app.store.Get()
	bot, err := callerBot(cfg, h.caller(caller), argString(args, "botId"))
	if err != nil {
		return nil, err
	}
	sid := argString(args, "sessionId")
	if sid == "" {
		return nil, control.Fail("Need a session id.")
	}
	if err := botMayFollow(cfg, bot, sid); err != nil {
		return nil, err
	}
	if err := h.app.AddBotFollowedSession(bot.ID, sid); err != nil {
		return nil, control.Fail(err.Error())
	}
	if h.app.follows != nil {
		h.app.follows.Follow(caller, sid)
	}
	view := h.viewOfSessionID(sid)
	return map[string]any{
		"ok": true, "botId": bot.ID, "sessionId": sid, "status": view.Status,
	}, nil
}

func teamDTOView(t TeamDTO, statusOf func(string) control.SessionStatus) map[string]any {
	members := make([]map[string]any, 0, len(t.Members))
	for _, m := range t.Members {
		entry := map[string]any{
			"sessionId": m.SessionID, "role": m.Role, "name": m.Name,
			"adapterId": m.AdapterID, "state": m.State,
		}
		if statusOf != nil && m.SessionID != "" {
			entry["status"] = statusOf(m.SessionID)
		}
		members = append(members, entry)
	}
	return map[string]any{
		"teamId": t.ID, "title": t.Title, "projectId": t.ProjectID,
		"leadSessionId": t.LeadSessionID, "status": t.Status, "members": members,
	}
}

func (h *controlHost) ListTeams(caller string, args map[string]any) (any, error) {
	_ = caller
	projectID := argString(args, "projectId")
	list := h.app.ListTeams()
	out := make([]map[string]any, 0, len(list))
	for _, t := range list {
		if projectID != "" && t.ProjectID != projectID {
			continue
		}
		out = append(out, teamDTOView(t, nil))
	}
	return out, nil
}

func (h *controlHost) GetTeam(caller string, args map[string]any) (any, error) {
	_ = caller
	teamID := argString(args, "teamId")
	if teamID == "" {
		return nil, control.Fail("Need a team id.")
	}
	for _, t := range h.app.ListTeams() {
		if t.ID != teamID {
			continue
		}
		return teamDTOView(t, h.SessionStatus), nil
	}
	return nil, control.Fail("Team not found.")
}

func (h *controlHost) SetTeamMemberState(caller string, args map[string]any) (any, error) {
	teamID := argString(args, "teamId")
	sessionID := argString(args, "sessionId")
	state := argString(args, "state")
	if teamID == "" || sessionID == "" || state == "" {
		return nil, control.Fail("Need teamId, sessionId, and state.")
	}
	if err := h.ensureCallerMaySteerTeam(caller, teamID); err != nil {
		return nil, err
	}
	switch state {
	case "active", "waiting", "done", "dismissed":
	default:
		return nil, control.Fail("State must be active, waiting, done, or dismissed.")
	}
	if err := h.app.SetTeamMemberState(teamID, sessionID, state); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "teamId": teamID, "sessionId": sessionID, "state": state}, nil
}

func (h *controlHost) SendTeamPrompt(caller string, args map[string]any) (any, error) {
	teamID := argString(args, "teamId")
	sessionID := argString(args, "sessionId")
	prompt := args["prompt"]
	promptStr, _ := prompt.(string)
	promptStr = strings.TrimSpace(promptStr)
	if teamID == "" || sessionID == "" || promptStr == "" {
		return nil, control.Fail("Need teamId, sessionId, and prompt.")
	}
	if err := h.ensureCallerMaySteerTeam(caller, teamID); err != nil {
		return nil, err
	}
	found := false
	dismissed := false
	for _, t := range h.app.ListTeams() {
		if t.ID != teamID {
			continue
		}
		for _, m := range t.Members {
			if m.SessionID == sessionID {
				found = true
				dismissed = m.State == "dismissed"
				break
			}
		}
	}
	if !found {
		return nil, control.Fail("That session is not on this team.")
	}
	if dismissed {
		return nil, control.Fail("That member has already been released.")
	}
	if err := h.app.submitPrompt(sessionID, promptStr); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "teamId": teamID, "sessionId": sessionID}, nil
}

func (h *controlHost) ensureCallerMaySteerTeam(caller, teamID string) error {
	for _, t := range h.app.ListTeams() {
		if t.ID != teamID {
			continue
		}
		if t.LeadSessionID == caller {
			return nil
		}
		return control.Fail("Only the team lead can steer this team.")
	}
	return control.Fail("Team not found.")
}

// --- App helpers used by expanded control tools ---

func (a *App) AddBotFollowedSession(botID, sessionID string) error {
	botID = strings.TrimSpace(botID)
	sessionID = strings.TrimSpace(sessionID)
	if botID == "" || sessionID == "" {
		return fmt.Errorf("bot and session required")
	}
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Bots {
			if cfg.Bots[i].ID != botID {
				continue
			}
			found = true
			for _, id := range cfg.Bots[i].FollowedSessionIDs {
				if id == sessionID {
					return
				}
			}
			cfg.Bots[i].FollowedSessionIDs = append(cfg.Bots[i].FollowedSessionIDs, sessionID)
			return
		}
	})
	if !found {
		return fmt.Errorf("bot not found")
	}
	if a.app != nil {
		a.emit("bots:changed")
	}
	return nil
}

func (a *App) RemoveBotFollowedSession(botID, sessionID string) error {
	botID = strings.TrimSpace(botID)
	sessionID = strings.TrimSpace(sessionID)
	if botID == "" || sessionID == "" {
		return fmt.Errorf("bot and session required")
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Bots {
			if cfg.Bots[i].ID != botID {
				continue
			}
			kept := cfg.Bots[i].FollowedSessionIDs[:0]
			for _, id := range cfg.Bots[i].FollowedSessionIDs {
				if id == sessionID {
					continue
				}
				kept = append(kept, id)
			}
			cfg.Bots[i].FollowedSessionIDs = kept
			return
		}
	})
	if a.app != nil {
		a.emit("bots:changed")
	}
	return nil
}

func (a *App) AddBotWorktree(botID, path string) error {
	botID = strings.TrimSpace(botID)
	path = strings.TrimSpace(path)
	if botID == "" || path == "" {
		return fmt.Errorf("bot and path required")
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Bots {
			if cfg.Bots[i].ID != botID {
				continue
			}
			for _, id := range cfg.Bots[i].WorktreeIDs {
				if id == path {
					return
				}
			}
			cfg.Bots[i].WorktreeIDs = append(cfg.Bots[i].WorktreeIDs, path)
			return
		}
	})
	if a.app != nil {
		a.emit("bots:changed")
	}
	return nil
}

func (a *App) RemoveBotWorktree(botID, path string) error {
	botID = strings.TrimSpace(botID)
	path = strings.TrimSpace(path)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Bots {
			if cfg.Bots[i].ID != botID {
				continue
			}
			kept := cfg.Bots[i].WorktreeIDs[:0]
			for _, id := range cfg.Bots[i].WorktreeIDs {
				if id == path {
					continue
				}
				kept = append(kept, id)
			}
			cfg.Bots[i].WorktreeIDs = kept
			return
		}
	})
	if a.app != nil {
		a.emit("bots:changed")
	}
	return nil
}

func (a *App) UpdateBotJob(jobID string, status, question, result *string) (config.BotJobMeta, error) {
	jobID = strings.TrimSpace(jobID)
	if jobID == "" {
		return config.BotJobMeta{}, fmt.Errorf("job not found")
	}
	var out config.BotJobMeta
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.BotJobs {
			if cfg.BotJobs[i].ID != jobID {
				continue
			}
			found = true
			if status != nil && strings.TrimSpace(*status) != "" {
				cfg.BotJobs[i].Status = strings.TrimSpace(*status)
				switch cfg.BotJobs[i].Status {
				case bots.JobDone, bots.JobFailed, bots.JobCancelled:
					if cfg.BotJobs[i].EndedAt == 0 {
						cfg.BotJobs[i].EndedAt = time.Now().UnixMilli()
					}
				case bots.JobRunning:
					if cfg.BotJobs[i].StartedAt == 0 {
						cfg.BotJobs[i].StartedAt = time.Now().UnixMilli()
					}
				case bots.JobNeedsYou:
					// keep running timestamps
				}
			}
			if question != nil {
				cfg.BotJobs[i].Question = *question
				if strings.TrimSpace(*question) != "" && cfg.BotJobs[i].Status == bots.JobRunning {
					cfg.BotJobs[i].Status = bots.JobNeedsYou
				}
			}
			if result != nil {
				cfg.BotJobs[i].Result = *result
			}
			out = cfg.BotJobs[i]
			return
		}
	})
	if !found {
		return config.BotJobMeta{}, fmt.Errorf("job not found")
	}
	if out.Status == bots.JobNeedsYou {
		a.wakeBotBubble(out.BotID)
	}
	if a.app != nil {
		a.emit("bots:changed")
	}
	return out, nil
}

func (a *App) sessionOutputTail(sessionID string, maxChars int) (string, uint64) {
	if a.scrollback == nil || sessionID == "" {
		return "", 0
	}
	raw, seq := a.scrollback.Snapshot(sessionID)
	if len(raw) == 0 {
		return "", seq
	}
	text := stripControlsForAgent(raw)
	if maxChars > 0 && utf8.RuneCountInString(text) > maxChars {
		runes := []rune(text)
		text = string(runes[len(runes)-maxChars:])
	}
	return text, seq
}

func stripControlsForAgent(in []byte) string {
	if len(in) == 0 {
		return ""
	}
	out := make([]byte, 0, len(in))
	i := 0
	for i < len(in) {
		c := in[i]
		if c == 0x1b {
			// Skip CSI / OSC-ish escapes best-effort.
			i++
			if i < len(in) && (in[i] == '[' || in[i] == ']') {
				start := in[i]
				i++
				for i < len(in) {
					ch := in[i]
					i++
					if start == '[' && ch >= 0x40 && ch <= 0x7e {
						break
					}
					if start == ']' && (ch == 0x07 || ch == 0x9c) {
						break
					}
					if start == ']' && ch == 0x1b && i < len(in) && in[i] == '\\' {
						i++
						break
					}
				}
				continue
			}
			continue
		}
		if c < 0x20 {
			if c == '\n' {
				out = append(out, '\n')
			} else if c == '\t' {
				out = append(out, '\t')
			}
			i++
			continue
		}
		if c == 0x7f {
			i++
			continue
		}
		out = append(out, c)
		i++
	}
	return strings.TrimSpace(string(out))
}
