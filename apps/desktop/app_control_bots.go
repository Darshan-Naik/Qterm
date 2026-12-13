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
	"qterm/internal/sessionlaunch"
)

const (
	botPeerLimitPerHour  = 30
	botMoodDefaultSec    = 60
	botMoodMaxSec        = 600
)

func (h *controlHost) allowPeerSend(senderID string, count int, now time.Time) bool {
	h.app.botPeerMu.Lock()
	defer h.app.botPeerMu.Unlock()
	if h.app.botPeerSent == nil {
		h.app.botPeerSent = map[string][]time.Time{}
	}
	cutoff := now.Add(-time.Hour)
	recent := h.app.botPeerSent[senderID][:0]
	for _, t := range h.app.botPeerSent[senderID] {
		if t.After(cutoff) {
			recent = append(recent, t)
		}
	}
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

func (h *controlHost) jobViewWithProject(j config.BotJobMeta) map[string]any {
	v := jobView(j)
	if name := h.app.projectName(j.ProjectID); name != "" {
		v["projectName"] = name
	} else {
		v["projectName"] = "Home"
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
	projectID := argString(args, "projectId")
	if projectID == "" {
		projectID = project.HomeID
	} else if projectID != project.HomeID {
		if h.app.projects == nil {
			return nil, control.Fail(fmt.Sprintf("No project %q. Use list_projects to see what there is.", projectID))
		}
		if _, ok := h.app.projects.Get(projectID); !ok {
			return nil, control.Fail(fmt.Sprintf("No project %q. Use list_projects to see what there is.", projectID))
		}
	}
	adapterID := argString(args, "adapterId")
	if adapterID == "" {
		adapterID = bot.AdapterID
	}
	if adapterID == "" {
		adapterID = h.app.defaultAdapterID()
	}
	sess, err := h.app.createAgentSession(sessionlaunch.Spec{
		ProjectID: projectID,
		Name:      title,
		AdapterID: adapterID,
		View:      sessionlaunch.ViewChat,
		CreatedBy: "bot",
		ParentID:  caller,
	})
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	job, err := h.app.AttachBotJob(bot.ID, title, brief, projectID, sess.ID)
	if err != nil {
		h.app.removeSessionMeta(sess.ID)
		h.app.stopSession(sess.ID)
		return nil, control.Fail(err.Error())
	}
	_ = h.app.submitPrompt(sess.ID, bots.JobFirstPrompt(title, brief))
	return h.jobViewWithProject(job), nil
}

func (h *controlHost) BotJobs(caller string, args map[string]any) (any, error) {
	bot, err := callerBot(h.app.store.Get(), h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	liveOnly := argBool(args, "live", false)
	list := h.app.ListBotJobs()
	filtered := make([]config.BotJobMeta, 0, len(list))
	for _, j := range list {
		if j.BotID != bot.ID {
			continue
		}
		if liveOnly && !bots.LiveJob(j.Status) {
			continue
		}
		filtered = append(filtered, j)
	}
	sort.Slice(filtered, func(i, j int) bool {
		return filtered[i].CreatedAt.After(filtered[j].CreatedAt)
	})
	out := make([]map[string]any, 0, len(filtered))
	for _, j := range filtered {
		out = append(out, h.jobViewWithProject(j))
	}
	return map[string]any{"jobs": out}, nil
}

func (h *controlHost) BotMessageJob(caller string, args map[string]any) (any, error) {
	cfg := h.app.store.Get()
	bot, err := callerBot(cfg, h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	jobID := argString(args, "jobId")
	message := argString(args, "message")
	if jobID == "" || message == "" {
		return nil, control.Fail("Need jobId and message.")
	}
	job, err := jobOfBot(cfg, bot, jobID)
	if err != nil {
		return nil, err
	}
	if job.Status == bots.JobQueued {
		return nil, control.Fail("That job has not started yet. Cancel it and dispatch it again with a better brief.")
	}
	if job.SessionID == "" || !h.sessionExists(job.SessionID) {
		return nil, control.Fail("That job's worker is gone. Dispatch a new job instead.")
	}
	var updated config.BotJobMeta
	_ = h.app.store.Update(func(c *config.AppConfig) {
		for i := range c.BotJobs {
			if c.BotJobs[i].ID == job.ID {
				c.BotJobs[i].Status = bots.JobRunning
				c.BotJobs[i].Question = ""
				c.BotJobs[i].EndedAt = 0
				updated = c.BotJobs[i]
				return
			}
		}
	})
	if h.app.app != nil {
		h.app.emit("bots:changed")
	}
	if err := h.app.submitPrompt(job.SessionID, message); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "job": h.jobViewWithProject(updated)}, nil
}

func (h *controlHost) BotSessions(caller string, args map[string]any) (any, error) {
	_ = args
	cfg := h.app.store.Get()
	bot, err := callerBot(cfg, h.caller(caller), "")
	if err != nil {
		return nil, err
	}
	st := harnessStateOf(cfg)
	out := make([]map[string]any, 0, len(bot.FollowedSessionIDs))
	liveIDs := make([]string, 0, len(bot.FollowedSessionIDs))
	for _, sid := range bot.FollowedSessionIDs {
		meta, ok := sessionByID(cfg, sid)
		if !ok || sid == bot.SessionID || managed.IsManaged(st, sid) || managed.IsBotSession(st, sid) || meta.Kind != sessionlaunch.KindAgent {
			continue
		}
		liveIDs = append(liveIDs, sid)
		projName := h.app.projectName(meta.ProjectID)
		if projName == "" {
			projName = "Home"
		}
		out = append(out, map[string]any{
			"sessionId":   meta.ID,
			"name":        meta.Name,
			"projectId":   meta.ProjectID,
			"projectName": projName,
			"status":      h.SessionStatus(meta.ID),
		})
	}
	if len(liveIDs) != len(bot.FollowedSessionIDs) {
		_ = h.app.store.Update(func(c *config.AppConfig) {
			for i := range c.Bots {
				if c.Bots[i].ID == bot.ID {
					c.Bots[i].FollowedSessionIDs = liveIDs
					return
				}
			}
		})
	}
	return map[string]any{"following": out}, nil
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
	var keys []string
	switch v := args["to"].(type) {
	case string:
		if s := strings.TrimSpace(v); s != "" {
			keys = append(keys, s)
		}
	case []any:
		for _, item := range v {
			if s, ok := item.(string); ok && strings.TrimSpace(s) != "" {
				keys = append(keys, strings.TrimSpace(s))
			}
		}
	case []string:
		for _, s := range v {
			if s = strings.TrimSpace(s); s != "" {
				keys = append(keys, s)
			}
		}
	}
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
		if target.SessionID == "" {
			continue
		}
		_ = h.app.submitPrompt(target.SessionID, framed)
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
	note = strings.Join(strings.Fields(note), " ")
	line := fmt.Sprintf("- %s: %s", time.Now().Format("2006-01-02"), note)
	cur, err := h.app.BotMemoryRead(bot.ID)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	cur = strings.TrimSpace(cur)
	next := line
	if cur != "" {
		next = cur + "\n" + line
	}
	res := h.app.BotMemoryWrite(bot.ID, next+"\n")
	if !res.OK {
		return nil, control.Fail(res.Error)
	}
	return map[string]any{"ok": true}, nil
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
	text, err := h.app.BotMemoryRead(bot.ID)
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
	res := h.app.BotMemoryWrite(bot.ID, content)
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
	if mood == "" {
		return nil, control.Fail("Need a mood.")
	}
	if mood == "neutral" {
		_, err := h.app.SetBotExpression(bot.ID, "", 0)
		if err != nil {
			return nil, control.Fail(err.Error())
		}
		return map[string]any{"ok": true, "mood": "neutral", "until": nil}, nil
	}
	if !bots.ValidMood(mood) {
		return nil, control.Fail("Unknown mood. Use one of: happy, excited, celebrating, proud, curious, focused, cool, sad, sleepy, neutral.")
	}
	secs := botMoodDefaultSec
	if s, ok := argFloat(args, "seconds"); ok && s > 0 {
		secs = int(s)
		if secs > botMoodMaxSec {
			secs = botMoodMaxSec
		}
	}
	updated, err := h.app.SetBotExpression(bot.ID, mood, int64(secs)*1000)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	var until any
	if updated.Expression != nil {
		until = updated.Expression.Until
	}
	return map[string]any{"ok": true, "mood": mood, "until": until}, nil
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
	framed := bots.FormatPeerMessage(bot.Name, bot.ID, message, "session")
	if err := h.app.submitPrompt(target.ID, framed); err != nil {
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
	following := []string{}
	for _, b := range h.app.ListBots() {
		if b.ID == bot.ID {
			following = append(following, b.FollowedSessionIDs...)
			break
		}
	}
	return map[string]any{"ok": true, "following": following}, nil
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
	framed := bots.FormatSessionMessage(callerName, caller, message)
	if err := h.app.submitPrompt(target.SessionID, framed); err != nil {
		return nil, control.Fail(err.Error())
	}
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
	out := botView(bot)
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
	out := botView(updated)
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
	h.app.endJob(caller, status, summary)
	return map[string]any{
		"ok":      true,
		"jobId":   job.ID,
		"status":  status,
		"message": "Reported. End your turn now — there is nothing more to do unless the bot writes back.",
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
	_ = h.app.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.BotJobs {
			if cfg.BotJobs[i].ID == job.ID {
				cfg.BotJobs[i].Status = bots.JobNeedsYou
				cfg.BotJobs[i].Question = question
				job = cfg.BotJobs[i]
				return
			}
		}
	})
	if h.app.app != nil {
		h.app.emit("bots:changed")
	}
	h.app.wakeBotBubble(job.BotID)
	h.app.notifyBotForJob(job, bots.JobMessageNeedsYou, question)
	return map[string]any{
		"ok":      true,
		"jobId":   job.ID,
		"status":  bots.JobNeedsYou,
		"message": "Asked. End your turn now and wait for the answer.",
	}, nil
}
