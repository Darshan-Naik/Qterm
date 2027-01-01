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

// argStrings reads a list of names, or a single one given on its own.
func argStrings(args map[string]any, key string) []string {
	var raw []any
	switch v := args[key].(type) {
	case string:
		raw = []any{v}
	case []any:
		raw = v
	case []string:
		for _, s := range v {
			raw = append(raw, s)
		}
	}
	out := make([]string, 0, len(raw))
	for _, item := range raw {
		if s, ok := item.(string); ok && strings.TrimSpace(s) != "" {
			out = append(out, strings.TrimSpace(s))
		}
	}
	return out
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
	p, err := h.app.worktreeProject(projectID)
	return p.Path, err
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
	if err := h.needSession(sid); err != nil {
		return nil, err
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
		ID: meta.ID, Name: meta.Name, ProjectID: meta.ProjectID, Cwd: meta.Cwd,
		AdapterID: meta.AdapterID, ParentSessionID: meta.ParentSessionID,
		CreatedBy: meta.CreatedBy,
	})
}

func (h *controlHost) FollowSession(caller string, args map[string]any) (any, error) {
	sid := argString(args, "sessionId")
	if sid == "" {
		return nil, control.Fail("Need a session id.")
	}
	if err := h.needSession(sid); err != nil {
		return nil, err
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
	if err := h.needSession(sid); err != nil {
		return nil, err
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

// How much of a session's output one read returns.
const (
	outputDefaultChars = 4_000
	outputMinChars     = 200
	outputMaxChars     = 100_000
)

func outputChars(args map[string]any) int {
	n, ok := argFloat(args, "maxChars")
	if !ok || n <= 0 {
		return outputDefaultChars
	}
	return int(min(max(n, outputMinChars), outputMaxChars))
}

func (h *controlHost) ReadSessionOutput(caller string, args map[string]any) (any, error) {
	_ = caller
	sid := argString(args, "sessionId")
	if sid == "" {
		return nil, control.Fail("Need a session id.")
	}
	if !h.sessionExists(sid) {
		return nil, control.Fail(fmt.Sprintf("No session %q. Use list_sessions to see what there is.", sid))
	}
	limit := outputChars(args)
	// A chat has no terminal to read: the conversation itself, as text.
	if meta, ok := h.app.sessionMeta(sid); ok && h.app.chatRouted(sid) {
		before := -1
		if n, ok := argFloat(args, "before"); ok && n >= 0 {
			before = int(n)
		}
		text, start := h.app.chatTranscript(meta, limit, before)
		return map[string]any{
			"sessionId": sid, "text": text, "start": start, "truncated": start > 0, "maxChars": limit,
		}, nil
	}
	text, seq := h.app.sessionOutputTail(sid, limit)
	return map[string]any{
		"sessionId": sid, "text": text, "seq": seq, "maxChars": limit,
	}, nil
}

func (h *controlHost) ListWorktrees(caller string, args map[string]any) (any, error) {
	projectID := h.resolveProjectID(caller, argString(args, "projectId"))
	path, err := h.projectPath(projectID)
	if err != nil {
		return nil, err
	}
	trees := git.ListWorktrees(path)
	p, known := h.app.projects.Get(projectID)
	review := known && argBool(args, "review", false)
	out := make([]map[string]any, 0, len(trees))
	for _, wt := range trees {
		view := map[string]any{
			"path": wt.Path, "branch": wt.Branch, "main": wt.Main,
			"bare": wt.Bare, "locked": wt.Locked,
		}
		if review && !wt.Main && !wt.Bare && !wt.Prunable {
			row := h.app.worktreeRow(projectWorktree{project: p, tree: wt}, time.Now())
			view["state"], view["keeps"], view["lastActive"] = row.State, row.Keeps, row.LastActive
		}
		out = append(out, view)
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
	made, err := h.app.createWorktree(caller, worktreeRequest{
		ProjectID: projectID,
		Branch:    argString(args, "branch"),
		From:      argString(args, "commitish"),
		Path:      argString(args, "path"),
		NoSetup:   !argBool(args, "runSetup", true),
	})
	if err != nil {
		return nil, err
	}
	out := map[string]any{
		"ok": true, "projectId": projectID, "path": made.Path, "branch": made.Branch,
		"createdBranch": made.NewBranch,
		"copied":        made.Copied, "linked": made.Linked,
	}
	if made.Setup != "" {
		out["setupCommand"], out["note"] = made.Setup, "The project's setup script is running there now. Do not run it again."
	}
	return out, nil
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
	if msg := h.app.unsavedInTheWay(wtPath); msg != "" {
		return nil, control.Fail(msg)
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
		h.app.forgetBotWorktree(botID, wtPath)
	}
	return map[string]any{"ok": true, "path": wtPath}, nil
}

func (h *controlHost) botView(b config.BotMeta) map[string]any {
	running, waiting := 0, 0
	for _, j := range h.app.ListBotJobs() {
		if j.BotID != b.ID || !bots.LiveJob(j.Status) {
			continue
		}
		running++
		if bots.WaitingOnUser(j.Status, j.Question) {
			waiting++
		}
	}
	return map[string]any{
		"botId": b.ID, "name": b.Name, "purpose": b.Purpose,
		"adapterId": b.AdapterID, "sessionId": b.SessionID, "color": b.Color,
		"link": sessionLink(b.SessionID, b.Name), "jobsRunning": running, "jobsWaitingOnUser": waiting,
	}
}

// sessionLink is markdown that opens a session in the app.
func sessionLink(id, name string) string {
	name = strings.NewReplacer("[", " ", "]", " ").Replace(name)
	return "[" + strings.TrimSpace(name) + "](qterm://session/" + id + ")"
}

func (h *controlHost) ListBots(caller string, args map[string]any) (any, error) {
	_ = caller
	_ = args
	list := h.app.ListBots()
	out := make([]map[string]any, 0, len(list))
	for _, b := range list {
		out = append(out, h.botView(b))
	}
	return out, nil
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
	return map[string]any{"ok": true, "sessionId": sid, "following": h.followedSessions(bot.ID)}, nil
}

func orchestratorDTOView(t OrchestratorDTO, statusOf func(string) control.SessionStatus) map[string]any {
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
		"orchestratorId": t.ID, "title": t.Title, "projectId": t.ProjectID,
		"leadSessionId": t.LeadSessionID, "status": t.Status, "members": members,
	}
}

func (h *controlHost) ListOrchestrators(caller string, args map[string]any) (any, error) {
	_ = caller
	projectID, archived := argString(args, "projectId"), argBool(args, "archived", false)
	if err := h.knownProject(projectID); err != nil {
		return nil, err
	}
	list := h.app.ListOrchestrators()
	out := make([]map[string]any, 0, len(list))
	for _, t := range list {
		if (projectID != "" && normProjectID(t.ProjectID) != projectID) || (t.ArchivedAt > 0) != archived {
			continue
		}
		view := orchestratorDTOView(t, nil)
		if p, ok := h.projectMeta(t.ProjectID); ok {
			view["projectName"] = p.Name
		}
		managedBy := "the user"
		if keeper, ok := h.app.owners().KeeperOfTeam(t.ID); ok {
			managedBy = keeper.Name
		}
		view["managedBy"] = managedBy
		if t.Summary != "" {
			view["summary"] = t.Summary
		}
		out = append(out, view)
	}
	return out, nil
}

func (h *controlHost) GetOrchestrator(caller string, args map[string]any) (any, error) {
	_ = caller
	orchestratorID := argString(args, "orchestratorId")
	if orchestratorID == "" {
		return nil, control.Fail("Need an orchestrator id.")
	}
	for _, t := range h.app.ListOrchestrators() {
		if t.ID != orchestratorID {
			continue
		}
		return orchestratorDTOView(t, h.SessionStatus), nil
	}
	return nil, control.Fail("Orchestrator not found.")
}

func (h *controlHost) SetOrchestratorMemberState(caller string, args map[string]any) (any, error) {
	orchestratorID := argString(args, "orchestratorId")
	sessionID := argString(args, "sessionId")
	state := argString(args, "state")
	if orchestratorID == "" || sessionID == "" || state == "" {
		return nil, control.Fail("Need orchestratorId, sessionId, and state.")
	}
	if err := h.ensureCallerMaySteerOrchestrator(caller, orchestratorID); err != nil {
		return nil, err
	}
	switch state {
	case "active", "waiting", "done", "dismissed":
	default:
		return nil, control.Fail("State must be active, waiting, done, or dismissed.")
	}
	if err := h.app.setOrchestratorMemberState(orchestratorID, sessionID, state); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "orchestratorId": orchestratorID, "sessionId": sessionID, "state": state}, nil
}

func (h *controlHost) SendOrchestratorPrompt(caller string, args map[string]any) (any, error) {
	orchestratorID := argString(args, "orchestratorId")
	sessionID := argString(args, "sessionId")
	prompt := args["prompt"]
	promptStr, _ := prompt.(string)
	promptStr = strings.TrimSpace(promptStr)
	if orchestratorID == "" || sessionID == "" || promptStr == "" {
		return nil, control.Fail("Need orchestratorId, sessionId, and prompt.")
	}
	if err := h.ensureCallerMaySteerOrchestrator(caller, orchestratorID); err != nil {
		return nil, err
	}
	found := false
	dismissed := false
	for _, t := range h.app.ListOrchestrators() {
		if t.ID != orchestratorID {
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
	return map[string]any{"ok": true, "orchestratorId": orchestratorID, "sessionId": sessionID}, nil
}

func (h *controlHost) ensureCallerMaySteerOrchestrator(caller, orchestratorID string) error {
	for _, t := range h.app.ListOrchestrators() {
		if t.ID != orchestratorID {
			continue
		}
		if t.LeadSessionID == caller {
			return nil
		}
		return control.Fail("Only the lead can steer this orchestrator.")
	}
	return control.Fail("Orchestrator not found.")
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
	if a.running() {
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
	if a.running() {
		a.emit("bots:changed")
	}
	return nil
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
