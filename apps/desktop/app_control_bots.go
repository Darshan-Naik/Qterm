package main

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"qterm/internal/bots"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/managed"
	"qterm/internal/memory"
	"qterm/internal/project"
)

// botPeerLimitPerHour is how many messages one bot or session may send bots in
// an hour. Two that answer each other without end would run until something
// stopped them: this is that something.
const botPeerLimitPerHour = 30

func (h *controlHost) allowPeerSend(senderID string, count int, now time.Time) bool {
	h.app.botPeerMu.Lock()
	defer h.app.botPeerMu.Unlock()
	if h.app.botPeerSent == nil {
		h.app.botPeerSent = map[string][]time.Time{}
	}
	recent := withinLastHour(h.app.botPeerSent[senderID], now)
	if len(recent)+count > botPeerLimitPerHour {
		h.app.botPeerSent[senderID] = recent
		return false
	}
	for i := 0; i < count; i++ {
		recent = append(recent, now)
	}
	h.app.botPeerSent[senderID] = recent
	return true
}

func (h *controlHost) recordBotAsker(botID, sessionID string) {
	h.app.botPeerMu.Lock()
	defer h.app.botPeerMu.Unlock()
	if h.app.botAskers == nil {
		h.app.botAskers = map[string]map[string]bool{}
	}
	if h.app.botAskers[botID] == nil {
		h.app.botAskers[botID] = map[string]bool{}
	}
	h.app.botAskers[botID][sessionID] = true
}

func (h *controlHost) hasBotAsker(botID, sessionID string) bool {
	h.app.botPeerMu.Lock()
	defer h.app.botPeerMu.Unlock()
	return h.app.botAskers[botID][sessionID]
}

func (h *controlHost) findBotByKey(key string) (config.BotMeta, error) {
	key = strings.TrimSpace(key)
	wanted := strings.ToLower(key)
	all := h.app.ListBots()
	for _, b := range all {
		if b.ID == key || strings.ToLower(b.Name) == wanted {
			return b, nil
		}
	}
	if len(all) == 0 {
		return config.BotMeta{}, control.Fail("There are no bots yet.")
	}
	names := make([]string, 0, len(all))
	for _, b := range all {
		names = append(names, b.Name)
	}
	return config.BotMeta{}, control.Fail(fmt.Sprintf("No bot %q. The bots are: %s.", key, strings.Join(names, ", ")))
}

func jobView(j config.BotJobMeta) map[string]any {
	v := map[string]any{
		"jobId": j.ID, "title": j.Title, "status": j.Status, "projectId": j.ProjectID,
	}
	for key, val := range map[string]string{
		"sessionId": j.SessionID, "worktree": j.Cwd, "question": j.Question, "result": j.Result,
	} {
		if val != "" {
			v[key] = val
		}
	}
	return v
}

func (h *controlHost) jobViewWithProject(j config.BotJobMeta) map[string]any {
	v := jobView(j)
	v["projectName"] = "none"
	if name := h.app.projectName(j.ProjectID); name != "" {
		v["projectName"] = name
	}
	return v
}

func (h *controlHost) BotDispatch(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	title := argString(args, "title")
	brief := argString(args, "brief")
	if title == "" || brief == "" {
		return nil, control.Fail("Need a title and brief.")
	}
	projectID, worktree, err := h.dispatchPlace(argString(args, "projectId"), argString(args, "worktree"))
	if err != nil {
		return nil, err
	}
	adapterID := argString(args, "adapterId")
	job, err := h.app.dispatchBotJob(botJobInput{
		Bot: bot, ProjectID: projectID, Worktree: worktree,
		AdapterID: adapterID, Title: title, Brief: brief,
	})
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	out := h.jobViewWithProject(job)
	out["ok"] = true
	out["next"] = "Dispatch any other jobs now, then end your turn: with one line for the user if they just asked for this, otherwise with only " + bots.NothingToSay + ". The result arrives as a message; do not wait for it or check on it."
	// Nothing wakes a bot to tidy up, so what is left to put away is mentioned
	// while it is at work anyway.
	var ended []map[string]any
	for _, j := range h.app.ListBotJobs() {
		if j.BotID == bot.ID && !bots.LiveJob(j.Status) {
			ended = append(ended, map[string]any{"jobId": j.ID, "title": j.Title, "status": j.Status})
		}
	}
	if len(ended) > 0 {
		out["endedJobs"] = ended
		out["tidy"] = "Archive the ended jobs whose purpose is over with bot_archive_jobs, in one call."
	}
	return out, nil
}

// dispatchPlace is the project and checkout a job is about. A worktree says which
// project it belongs to; with neither, the job is about none.
func (h *controlHost) dispatchPlace(projectID, worktree string) (string, string, error) {
	if worktree != "" {
		p, ok := h.app.projectOfWorktree(worktree)
		if !ok || (projectID != "" && projectID != p.ID) {
			return "", "", control.Fail(fmt.Sprintf("No worktree at %q. Pass the path create_worktree returned.", worktree))
		}
		return p.ID, worktree, nil
	}
	if projectID == "" || projectID == project.HomeID {
		return project.HomeID, "", nil
	}
	if h.app.projects != nil {
		if _, ok := h.app.projects.Get(projectID); ok {
			return projectID, "", nil
		}
	}
	return "", "", control.Fail(fmt.Sprintf("No project %q. Use list_projects to see what there is.", projectID))
}

func (h *controlHost) BotJobs(caller string, args map[string]any) (any, error) {
	cfg := h.app.store.Get()
	bot, err := callerBot(cfg, h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	if argBool(args, "archived", false) {
		out := []map[string]any{}
		for _, j := range cfg.ArchivedBotJobs {
			if j.BotID == bot.ID {
				out = append(out, h.jobViewWithProject(j.BotJobMeta))
			}
		}
		return map[string]any{"archived": out}, nil
	}
	liveOnly := argBool(args, "live", false)
	jobs := []config.BotJobMeta{}
	for _, j := range cfg.BotJobs {
		if j.BotID == bot.ID && (!liveOnly || bots.LiveJob(j.Status)) {
			jobs = append(jobs, j)
		}
	}
	sort.SliceStable(jobs, func(i, k int) bool { return jobs[i].CreatedAt.After(jobs[k].CreatedAt) })
	out := make([]map[string]any, 0, len(jobs))
	for _, j := range jobs {
		out = append(out, h.jobViewWithProject(j))
	}
	return map[string]any{"jobs": out}, nil
}

// UpdateBotJob corrects the record of one of the bot's jobs.
func (h *controlHost) UpdateBotJob(caller string, args map[string]any) (any, error) {
	cfg := h.app.store.Get()
	bot, err := callerBot(cfg, h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	job, err := jobOfBot(cfg, bot, argString(args, "jobId"))
	if err != nil {
		return nil, err
	}
	status := argString(args, "status")
	switch status {
	case "", bots.JobRunning, bots.JobNeedsYou, bots.JobDone, bots.JobFailed:
	case bots.JobCancelled:
		if err := h.app.cancelBotJob(job.ID, "bot"); err != nil {
			return nil, control.Fail(err.Error())
		}
	default:
		return nil, control.Fail("Status must be running, needs-you, done, failed or cancelled.")
	}
	job, _ = h.app.updateBotJob(job.ID, func(j *config.BotJobMeta) {
		if q, ok := args["question"].(string); ok {
			j.Question = strings.TrimSpace(q)
		}
		if r, ok := args["result"].(string); ok {
			j.Result = strings.TrimSpace(r)
		}
		if status == "" || status == bots.JobCancelled {
			return
		}
		j.Status = status
		if bots.LiveJob(status) {
			j.EndedAt = 0
		} else if j.Question = ""; j.EndedAt == 0 {
			j.EndedAt = time.Now().UnixMilli()
		}
	})
	return h.jobViewWithProject(job), nil
}

func (h *controlHost) BotMessageJob(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	jobID := argString(args, "jobId")
	message := argString(args, "message")
	if jobID == "" || message == "" {
		return nil, control.Fail("Need jobId and message.")
	}
	job, err := h.app.messageBotJob(bot.ID, jobID, message)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "job": h.jobViewWithProject(job)}, nil
}

func (h *controlHost) BotArchiveJobs(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	ids := argStrings(args, "jobIds")
	if len(ids) == 0 {
		return nil, control.Fail("jobIds has to list at least one job.")
	}
	n, err := h.app.archiveBotJobs(bot.ID, ids)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "archived": n}, nil
}

func (h *controlHost) BotRestoreJob(caller string, args map[string]any) (any, error) {
	cfg := h.app.store.Get()
	bot, err := callerBot(cfg, h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	jobID := argString(args, "jobId")
	if j, ok := bots.FindArchivedJob(cfg, jobID); !ok || j.BotID != bot.ID {
		return nil, control.Fail("No such job in your archive. Use bot_jobs with archived to see it.")
	}
	job, err := h.app.restoreBotJob(jobID)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	out := h.jobViewWithProject(job)
	out["ok"] = true
	return out, nil
}

func (h *controlHost) BotSessions(caller string, args map[string]any) (any, error) {
	_ = args
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	return map[string]any{"following": h.followedSessions(bot.ID)}, nil
}

// followedSessions are the sessions a bot follows that can still be, with who
// holds each; the rest are dropped from its list.
func (h *controlHost) followedSessions(botID string) []map[string]any {
	cfg := h.app.store.Get()
	out := []map[string]any{}
	bot, ok := botByID(cfg, botID)
	if !ok {
		return out
	}
	owners := managed.Resolve(ownershipOf(cfg))
	live := make([]string, 0, len(bot.FollowedSessionIDs))
	for _, sid := range bot.FollowedSessionIDs {
		meta, ok := sessionByID(cfg, sid)
		if !ok || !followable(owners, meta) {
			continue
		}
		live = append(live, sid)
		run := meta.BotRun
		name := h.app.projectName(meta.ProjectID)
		if name == "" {
			name = "Home"
		}
		view := map[string]any{
			"sessionId": sid, "name": meta.Name, "projectId": meta.ProjectID, "projectName": name,
			"status":          h.SessionStatus(sid),
			"startedByYou":    run != nil && run.BotID == botID,
			"readOnlyForUser": run != nil && run.BotID == botID && run.ReadOnly,
		}
		if o, leads := h.app.teamLedBy(sid); leads {
			view["name"], view["orchestrator"] = o.Title, o.Status
		}
		out = append(out, view)
	}
	if len(live) != len(bot.FollowedSessionIDs) {
		_, _ = h.app.updateBotMeta(botID, func(b *config.BotMeta) { b.FollowedSessionIDs = live })
	}
	return out
}

func (h *controlHost) BotRoster(caller string, args map[string]any) (any, error) {
	_ = args
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	all := h.app.ListBots()
	out := make([]map[string]any, 0, len(all))
	for _, b := range all {
		if b.ID == bot.ID {
			continue
		}
		out = append(out, map[string]any{
			"botId":   b.ID,
			"name":    b.Name,
			"purpose": b.Purpose,
		})
	}
	return map[string]any{"bots": out}, nil
}

func (h *controlHost) BotTell(caller string, args map[string]any) (any, error) {
	from, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	message := argString(args, "message")
	if message == "" {
		return nil, control.Fail("There is nothing to send.")
	}
	var others []config.BotMeta
	for _, b := range h.app.ListBots() {
		if b.ID != from.ID {
			others = append(others, b)
		}
	}
	if len(others) == 0 {
		return nil, control.Fail("There are no other bots to talk to.")
	}
	keys := argStrings(args, "to")
	if len(keys) == 0 {
		return nil, control.Fail("Say which bot to tell (by name or id, or \"all\").")
	}
	var targets []config.BotMeta
	if len(keys) == 1 && strings.EqualFold(keys[0], "all") {
		targets = others
	} else {
		seen := map[string]bool{}
		otherNames := make([]string, 0, len(others))
		for _, b := range others {
			otherNames = append(otherNames, b.Name)
		}
		for _, key := range keys {
			wanted := strings.ToLower(key)
			var matched *config.BotMeta
			for i := range others {
				if others[i].ID == key || strings.ToLower(others[i].Name) == wanted {
					matched = &others[i]
					break
				}
			}
			if matched == nil {
				return nil, control.Fail(fmt.Sprintf("No bot %q. The other bots are: %s.", key, strings.Join(otherNames, ", ")))
			}
			if !seen[matched.ID] {
				seen[matched.ID] = true
				targets = append(targets, *matched)
			}
		}
	}
	if !h.allowPeerSend(from.ID, len(targets), time.Now()) {
		return nil, control.Fail("You have sent other bots too many messages in the last hour. Stop here and tell the user where things stand.")
	}
	framed := bots.FormatPeerMessage(from.Name, from.ID, message, "bot")
	sentNames := make([]string, 0, len(targets))
	for _, target := range targets {
		h.app.tellBot(target.ID, bots.Mail{Text: framed, Kind: bots.MailMessage})
		sentNames = append(sentNames, target.Name)
	}
	return map[string]any{"ok": true, "sentTo": sentNames}, nil
}

func (h *controlHost) BotRemember(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), argString(args, "botId"))
	if err != nil {
		return nil, err
	}
	note := strings.TrimSpace(argString(args, "note"))
	if note == "" {
		return nil, control.Fail("Need a note.")
	}
	was, err := h.app.BotMemoryRead(bot.ID)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	next, err := memory.Remember(was.Text, note, argStrings(args, "replaces"), time.Now())
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	if res := h.app.BotMemoryWrite(bot.ID, next+"\n", was.Version); !res.OK {
		return nil, control.Fail(res.Error)
	}
	out := map[string]any{"ok": true}
	// Past its room the oldest lines are no longer read back, and nothing else
	// would tell the bot so.
	if len(next)*5 > bots.MaxMemoryChars*4 {
		out["room"] = fmt.Sprintf("Your memory is at %d of %d characters; past that the oldest lines are lost. Merge lines that belong together, with replaces.", len(next), bots.MaxMemoryChars)
	}
	return out, nil
}

func (h *controlHost) BotReadMemory(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	noteName := argString(args, "note")
	if noteName != "" {
		text, err := memory.ReadBotNote(h.app.store.DataDir(), bot.ID, noteName)
		if err != nil {
			return nil, control.Fail(err.Error())
		}
		return map[string]any{"name": noteName, "content": text}, nil
	}
	text, err := memory.ReadBot(h.app.store.DataDir(), bot.ID)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	notes := memory.ListBotNotes(h.app.store.DataDir(), bot.ID)
	if notes == nil {
		notes = []memory.BotNote{}
	}
	return map[string]any{
		"memory": text,
		"path":   memory.BotMemoryPath(h.app.store.DataDir(), bot.ID),
		"notes":  notes,
	}, nil
}

func (h *controlHost) BotWriteMemory(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	content, _ := args["content"].(string)
	res := memory.WriteBot(h.app.store.DataDir(), bot.ID, content)
	if !res.OK {
		return nil, control.Fail(res.Error)
	}
	return map[string]any{"ok": true}, nil
}

func (h *controlHost) BotSaveNote(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	name := argString(args, "name")
	content, _ := args["content"].(string)
	note, err := memory.SaveBotNote(h.app.store.DataDir(), bot.ID, name, content)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "name": note.Name, "path": note.Path}, nil
}

func (h *controlHost) BotDeleteNote(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	name := argString(args, "name")
	if err := memory.DeleteBotNote(h.app.store.DataDir(), bot.ID, name); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "name": name}, nil
}

func (h *controlHost) BotExpress(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	mood := strings.ToLower(argString(args, "mood"))
	if mood == bots.NeutralMood {
		if _, err := h.app.SetBotExpression(bot.ID, "", 0); err != nil {
			return nil, control.Fail(err.Error())
		}
		return map[string]any{"ok": true, "mood": bots.NeutralMood, "until": nil}, nil
	}
	if !bots.ValidMood(mood) {
		return nil, control.Fail(fmt.Sprintf("Unknown mood. One of: %s, %s.", strings.Join(bots.Moods, ", "), bots.NeutralMood))
	}
	seconds, _ := argFloat(args, "seconds")
	updated, err := h.app.SetBotExpression(bot.ID, mood, bots.MoodDuration(seconds).Milliseconds())
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "mood": mood, "until": updated.Expression.Until}, nil
}

func (h *controlHost) BotAnswerSession(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	targetID := argString(args, "sessionId")
	message := argString(args, "message")
	if targetID == "" || message == "" {
		return nil, control.Fail("Need sessionId and message.")
	}
	if !h.hasBotAsker(bot.ID, targetID) {
		return nil, control.Fail("You can only answer a session that has asked you something. Work for a codebase goes through a job.")
	}
	target, ok := h.app.sessionMeta(targetID)
	if !ok {
		return nil, control.Fail("That session is gone.")
	}
	if err := h.app.answerSessionAs(bot, target, message); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "sentTo": target.Name}, nil
}

func (h *controlHost) BotCancelJob(caller string, args map[string]any) (any, error) {
	cfg := h.app.store.Get()
	bot, err := callerBot(cfg, h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	jobID := argString(args, "jobId")
	if jobID == "" {
		return nil, control.Fail("Need a job id.")
	}
	job, err := jobOfBot(cfg, bot, jobID)
	if err != nil {
		return nil, err
	}
	if err := h.app.cancelBotJob(job.ID, "bot"); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "jobId": job.ID, "status": bots.JobCancelled}, nil
}

func (h *controlHost) BotUnfollowSession(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), argString(args, "botId"))
	if err != nil {
		return nil, err
	}
	sid := argString(args, "sessionId")
	if sid == "" {
		return nil, control.Fail("Need a session id.")
	}
	if err := h.app.RemoveBotFollowedSession(bot.ID, sid); err != nil {
		return nil, control.Fail(err.Error())
	}
	if h.app.follows != nil {
		h.app.follows.Unfollow(caller, sid)
	}
	return map[string]any{"ok": true, "following": h.followedSessions(bot.ID)}, nil
}

func (h *controlHost) AskBot(caller string, args map[string]any) (any, error) {
	botKey := argString(args, "bot")
	message := argString(args, "message")
	if botKey == "" || message == "" {
		return nil, control.Fail("Need bot and message.")
	}
	target, err := h.findBotByKey(botKey)
	if err != nil {
		return nil, err
	}
	if target.SessionID == "" {
		return nil, control.Fail("That bot has no active conversation.")
	}
	if !h.allowPeerSend(caller, 1, time.Now()) {
		return nil, control.Fail("You have sent bots too many messages in the last hour. Stop here and tell the user where things stand.")
	}
	callerName := caller
	if meta, ok := h.app.sessionMeta(caller); ok && strings.TrimSpace(meta.Name) != "" {
		callerName = meta.Name
	}
	h.recordBotAsker(target.ID, caller)
	h.app.noteBotPrompt(target.SessionID)
	h.app.tellBot(target.ID, bots.Mail{
		Text: bots.FormatSessionMessage(callerName, caller, message), Kind: bots.MailMessage,
	})
	return map[string]any{"ok": true, "sentTo": target.Name, "botId": target.ID}, nil
}

func (h *controlHost) CreateBot(_ string, args map[string]any) (any, error) {
	name := argString(args, "name")
	purpose := argString(args, "purpose")
	soul := argString(args, "soul")
	if name == "" || purpose == "" || soul == "" {
		return nil, control.Fail("Need name, purpose, and soul.")
	}
	in := bots.Input{
		Name:      name,
		Purpose:   purpose,
		Soul:      soul,
		AdapterID: argString(args, "adapterId"),
		Color:     argString(args, "color"),
		Icon:      argString(args, "icon"),
	}
	if v, ok := args["showBubble"].(bool); ok {
		in.ShowBubble = &v
	}
	bot, err := h.app.CreateBot(in)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	out := h.botView(bot)
	out["ok"] = true
	return out, nil
}

func (h *controlHost) UpdateBot(_ string, args map[string]any) (any, error) {
	botKey := argString(args, "bot")
	if botKey == "" {
		return nil, control.Fail("Need bot (name or id from list_bots).")
	}
	existing, err := h.findBotByKey(botKey)
	if err != nil {
		return nil, err
	}
	in := bots.Input{
		Name:      existing.Name,
		Purpose:   existing.Purpose,
		Soul:      existing.Soul,
		AdapterID: existing.AdapterID,
		Color:     existing.Color,
		Icon:      existing.Icon,
	}
	if v := argString(args, "name"); v != "" {
		in.Name = v
	}
	if v, ok := args["purpose"].(string); ok {
		in.Purpose = strings.TrimSpace(v)
	}
	if v, ok := args["soul"].(string); ok {
		in.Soul = strings.TrimSpace(v)
	}
	if v := argString(args, "adapterId"); v != "" {
		in.AdapterID = v
	}
	if v := argString(args, "color"); v != "" {
		in.Color = v
	}
	if v := argString(args, "icon"); v != "" {
		in.Icon = v
	}
	if v, ok := args["showBubble"].(bool); ok {
		in.ShowBubble = &v
	}
	updated, err := h.app.UpdateBot(existing.ID, in)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	out := h.botView(updated)
	out["ok"] = true
	return out, nil
}

func (h *controlHost) JobReport(caller string, args map[string]any) (any, error) {
	c := h.caller(caller)
	if c.Role != control.RoleWorker {
		return nil, control.Fail("This session is not working on a job for a bot.")
	}
	summary := argString(args, "summary")
	if summary == "" {
		return nil, control.Fail("Need a summary of what you found or did.")
	}
	status := bots.JobDone
	if strings.EqualFold(argString(args, "status"), bots.JobFailed) {
		status = bots.JobFailed
	}
	job, _, ok := h.app.jobForSession(caller)
	if !ok {
		return nil, control.Fail("This session is not working on a job for a bot.")
	}
	if !bots.LiveJob(job.Status) {
		return nil, control.Fail("This job has already ended. Nothing more to report.")
	}
	if !h.app.endJob(caller, status, summary) {
		return nil, control.Fail("This job has already ended. Nothing more to report.")
	}
	return map[string]any{
		"ok":      true,
		"jobId":   job.ID,
		"status":  status,
		"message": "Reported. End your turn now: there is nothing more to do unless the bot writes back.",
	}, nil
}

func (h *controlHost) JobAsk(caller string, args map[string]any) (any, error) {
	c := h.caller(caller)
	if c.Role != control.RoleWorker {
		return nil, control.Fail("This session is not working on a job for a bot.")
	}
	question := argString(args, "question")
	if question == "" {
		return nil, control.Fail("Need a question.")
	}
	job, _, ok := h.app.jobForSession(caller)
	if !ok {
		return nil, control.Fail("This session is not working on a job for a bot.")
	}
	if !bots.LiveJob(job.Status) {
		return nil, control.Fail("This job has already ended.")
	}
	h.app.askBotFromJob(job, question)
	return map[string]any{
		"ok":      true,
		"jobId":   job.ID,
		"status":  bots.JobNeedsYou,
		"message": "Asked. End your turn now and wait for the answer.",
	}, nil
}
