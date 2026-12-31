package main

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/project"
	"qterm/internal/sessionlaunch"
)

// A bot's jobs, from the brief to the archive. The control tools and the
// bindings are thin shells over this file.

// ListBotJobs returns the jobs on every bot's list.
func (a *App) ListBotJobs() []config.BotJobMeta {
	if a.store == nil {
		return []config.BotJobMeta{}
	}
	if out := a.store.Get().BotJobs; out != nil {
		return out
	}
	return []config.BotJobMeta{}
}

// ArchivedBotJob is an ended job put away, as the UI lists it.
type ArchivedBotJob struct {
	ID         string `json:"id"`
	BotID      string `json:"botId"`
	Title      string `json:"title"`
	Status     string `json:"status"`
	ArchivedAt int64  `json:"archivedAt"`
}

// ListArchivedBotJobs returns every bot's archived jobs, newest first.
func (a *App) ListArchivedBotJobs() []ArchivedBotJob {
	out := []ArchivedBotJob{}
	if a.store == nil {
		return out
	}
	for _, j := range a.store.Get().ArchivedBotJobs {
		out = append(out, ArchivedBotJob{ID: j.ID, BotID: j.BotID, Title: j.Title, Status: j.Status, ArchivedAt: j.ArchivedAt})
	}
	return out
}

// BotJobForSession returns the job locking a session, if any.
func (a *App) BotJobForSession(sessionID string) *config.BotJobMeta {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return nil
	}
	for _, j := range a.ListBotJobs() {
		if j.SessionID == sessionID {
			return &j
		}
	}
	return nil
}

// updateBotJob edits a job and tells the UI. False when it is gone.
func (a *App) updateBotJob(jobID string, edit func(*config.BotJobMeta)) (config.BotJobMeta, bool) {
	var out config.BotJobMeta
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		found = bots.UpdateJob(cfg, jobID, func(j *config.BotJobMeta) {
			edit(j)
			out = *j
		})
	})
	if found {
		a.emit("bots:changed")
	}
	return out, found
}

// ── starting one ────────────────────────────────────────────────────────────

type botJobInput struct {
	Bot config.BotMeta
	// ProjectID is the project the job is about, and Worktree the checkout of it,
	// when that isn't its main one.
	ProjectID string
	Worktree  string
	AdapterID string
	Title     string
	Brief     string
}

// dispatchBotJob starts a worker on a brief, in the bot's own folder whatever the
// job is about: work in a project itself is a run (app_bot_runs.go). Every job
// starts at once: there is no limit to wait under.
func (a *App) dispatchBotJob(in botJobInput) (config.BotJobMeta, error) {
	if in.Brief == "" {
		return config.BotJobMeta{}, errors.New("A job needs a brief: it is all the worker will know.")
	}
	title := in.Title
	if title == "" {
		title = "Untitled job"
	}
	adapter := in.AdapterID
	if adapter == "" {
		adapter = in.Bot.AdapterID
	}
	adapter, err := a.crewAdapter(adapter)
	if err != nil {
		return config.BotJobMeta{}, err
	}
	dir, err := a.botWorkDir(in.Bot.ID)
	if err != nil {
		return config.BotJobMeta{}, err
	}
	now := time.Now()
	job := config.BotJobMeta{
		ID: shortBotID(), BotID: in.Bot.ID, Title: title, Brief: in.Brief,
		ProjectID: in.ProjectID, Cwd: in.Worktree, SessionID: shortBotID(),
		Status: bots.JobRunning, CreatedAt: now, StartedAt: now.UnixMilli(),
		Batch: a.budgets().Turn(in.Bot.SessionID),
	}
	// The job points at the session before the session exists: both the lock
	// and the worker's instructions are looked up through it, and neither may
	// see a gap.
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.BotJobs = append(cfg.BotJobs, job) })
	if _, err := a.createAgentSession(sessionlaunch.Spec{
		ID:        job.SessionID,
		ProjectID: project.HomeID,
		Name:      title,
		NameFixed: true,
		Cwd:       dir,
		AdapterID: adapter,
		View:      sessionlaunch.ViewChat,
		CreatedBy: "bot",
	}); err != nil {
		_ = a.store.Update(func(cfg *config.AppConfig) { bots.RemoveJob(cfg, job.ID) })
		return config.BotJobMeta{}, err
	}
	a.emit("bots:changed")
	// Starting the agent takes a while; the bot has its answer meanwhile. A
	// start that fails ends the job through the turn it opened.
	go func() { _ = a.sendToWorker(job.SessionID, bots.JobFirstPrompt(job.Title, job.Brief)) }()
	go a.tidyBotJobs(in.Bot.ID)
	return job, nil
}

// sendToWorker hands a worker a message, as its next turn when it is on one.
func (a *App) sendToWorker(sessionID, text string) error {
	if a.chat == nil {
		return errors.New("chat is not ready")
	}
	a.loadChatHistory(sessionID)
	_, err := a.chat.SubmitApp(sessionID, text, false)
	return err
}

// ── while it runs ───────────────────────────────────────────────────────────

// messageBotJob is a bot answering a worker, or sending an ended job back for
// another pass. Writing to an archived one brings it back.
func (a *App) messageBotJob(botID, jobID, text string) (config.BotJobMeta, error) {
	cfg := a.store.Get()
	job, ok := bots.FindJob(cfg, jobID)
	if !ok {
		if archived, found := bots.FindArchivedJob(cfg, jobID); found && archived.BotID == botID {
			restored, err := a.restoreBotJob(jobID)
			if err != nil {
				return config.BotJobMeta{}, err
			}
			job, ok = restored, true
		}
	}
	if !ok || job.BotID != botID {
		return config.BotJobMeta{}, fmt.Errorf("No job %q. Use bot_jobs to see yours.", jobID)
	}
	if _, live := a.sessionMeta(job.SessionID); !live {
		return config.BotJobMeta{}, errors.New("That job's worker is gone. Dispatch a new job instead.")
	}
	bot, _ := a.botByID(botID)
	job, _ = a.updateBotJob(job.ID, func(j *config.BotJobMeta) {
		j.Status = bots.JobRunning
		j.Question = ""
		j.EndedAt = 0
		// Another pass goes with whatever else this turn sends out.
		if turn := a.budgets().Turn(bot.SessionID); turn != "" {
			j.Batch = turn
		}
	})
	go func() { _ = a.sendToWorker(job.SessionID, text) }()
	return job, nil
}

// askBotFromJob is a worker that can't go on without a decision. The question
// goes to its bot, which answers it or asks the user in its own words.
func (a *App) askBotFromJob(job config.BotJobMeta, question string) {
	a.updateBotJob(job.ID, func(j *config.BotJobMeta) {
		j.Status = bots.JobNeedsYou
		j.Question = question
	})
	a.tellBotOfJob(job, bots.JobMessageNeedsYou, question, false)
}

// workerWaiting marks a job stopped on an approval, which only the user can
// settle, and back at work once it is answered.
func (a *App) workerWaiting(sessionID string, waiting bool) {
	job, _, ok := a.jobForSession(sessionID)
	if !ok {
		return
	}
	switch {
	case waiting && job.Status == bots.JobRunning:
		a.updateBotJob(job.ID, func(j *config.BotJobMeta) { j.Status = bots.JobNeedsYou })
		a.wakeBotBubble(job.BotID)
		// Results that were waiting for this one needn't: it may stay so for long.
		a.mailroom().Schedule(job.BotID)
	case !waiting && bots.WaitingOnUser(job.Status, job.Question):
		a.updateBotJob(job.ID, func(j *config.BotJobMeta) { j.Status = bots.JobRunning })
	default:
		return
	}
	a.emit("bot-overlay:changed", job.BotID)
}

// finishJobTurn is a worker's turn ending. more says it has another message
// waiting, so it isn't done.
func (a *App) finishJobTurn(ev chat.TurnEvent, more bool) {
	job, _, ok := a.jobForSession(ev.SessionID)
	if !ok {
		return
	}
	if job.Status != bots.JobRunning {
		// Ended: the worker has nothing more to do, so its agent need not stay
		// up. Its conversation reloads when opened.
		if !bots.LiveJob(job.Status) {
			a.closeACP(ev.SessionID)
		}
		return
	}
	if ev.Failed != "" {
		a.endJob(ev.SessionID, bots.JobFailed, "The worker's agent couldn't be started. "+ev.Failed)
		return
	}
	if more {
		return
	}
	if ev.Failure != nil {
		a.endJob(ev.SessionID, bots.JobFailed, "The worker's agent stopped on an error. "+ev.Failure.Text)
		a.closeACP(ev.SessionID)
		return
	}
	// It stopped without job_report. Its last reply is the best account of what
	// happened, so that is what the bot gets.
	reply := strings.TrimSpace(ev.Reply)
	if ev.Interrupted && reply == "" {
		a.endJob(ev.SessionID, bots.JobFailed, "The worker was stopped before it reported anything.")
		a.closeACP(ev.SessionID)
		return
	}
	if reply == "" {
		reply = "The worker finished without reporting anything. Use bot_message_job to ask it what it did."
	}
	a.endJob(ev.SessionID, bots.JobDone, reply)
	a.closeACP(ev.SessionID)
}

// endJob ends a worker's live job and tells its bot. Reports whether there was
// one.
func (a *App) endJob(sessionID, status, report string) bool {
	job, _, ok := a.jobForSession(sessionID)
	if !ok || !bots.LiveJob(job.Status) {
		return false
	}
	ended := false
	job, _ = a.updateBotJob(job.ID, func(j *config.BotJobMeta) {
		if ended = bots.LiveJob(j.Status); ended {
			j.Status = status
			j.Result = strings.TrimSpace(report)
			j.Question = ""
			j.EndedAt = time.Now().UnixMilli()
		}
	})
	if !ended {
		return false
	}
	kind := bots.JobMessageDone
	if status == bots.JobFailed {
		kind = bots.JobMessageFailed
	}
	a.tellBotOfJob(job, kind, report, true)
	a.emit("bot-overlay:changed", job.BotID)
	return true
}

// CancelBotJob stops a live job at the user's request and keeps its session
// readable.
func (a *App) CancelBotJob(jobID string) error {
	return a.cancelBotJob(jobID, "user")
}

func (a *App) cancelBotJob(jobID, by string) error {
	wasLive := false
	job, found := a.updateBotJob(strings.TrimSpace(jobID), func(j *config.BotJobMeta) {
		if wasLive = bots.LiveJob(j.Status); wasLive {
			j.Status = bots.JobCancelled
			j.EndedAt = time.Now().UnixMilli()
			j.Question = ""
		}
	})
	if !found {
		return fmt.Errorf("job not found")
	}
	if !wasLive {
		return nil
	}
	if job.SessionID != "" {
		_ = a.interruptAgent(job.SessionID)
		a.closeACP(job.SessionID)
	}
	if by == "user" {
		a.tellBotOfJob(job, bots.JobMessageCancelledByUser, "The user stopped this job.", true)
	}
	// Results that were waiting for this one needn't any more.
	a.mailroom().Schedule(job.BotID)
	a.emit("bot-overlay:changed", job.BotID)
	return nil
}

// StopAllBotJobs cancels every live job for a bot, and stops what it runs in
// projects.
func (a *App) StopAllBotJobs(botID string) error {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return fmt.Errorf("bot not found")
	}
	for _, j := range a.ListBotJobs() {
		if j.BotID == botID && bots.LiveJob(j.Status) {
			_ = a.CancelBotJob(j.ID)
		}
	}
	a.stopBotRuns(botID)
	return nil
}

// TakeOverBotJob ends the job's hold on its worker's session, which carries on
// as an ordinary one of the user's: listed in the project the job is about, in
// the folder it was working in.
func (a *App) TakeOverBotJob(jobID string) (string, error) {
	jobID = strings.TrimSpace(jobID)
	job, ok := bots.FindJob(a.store.Get(), jobID)
	if !ok {
		return "", fmt.Errorf("job not found")
	}
	if job.SessionID == "" {
		return "", fmt.Errorf("This job has no session.")
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		bots.RemoveJob(cfg, jobID)
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == job.SessionID {
				// The bot no longer has a claim on it.
				cfg.Sessions[i].CreatedBy = createdByAgent
				cfg.Sessions[i].ParentSessionID = ""
			}
		}
	})
	if meta, ok := a.sessionMeta(job.SessionID); ok {
		a.rehomeSession(meta.ID, spawnPlace{projectID: normProjectID(job.ProjectID), cwd: meta.Cwd})
	}
	// The agent's instructions were the worker's; the next message starts it
	// without them.
	a.closeACP(job.SessionID)
	if a.chat != nil {
		a.chat.SetWorking(job.SessionID, false)
	}
	if bots.LiveJob(job.Status) {
		a.tellBotOfJob(job, bots.JobMessageTakenOver, "The user took this session over and will finish it themselves. It is no longer your job.", true)
	}
	a.emit("bots:changed")
	a.emit("sessions:changed")
	return job.SessionID, nil
}

// ── when it is over ─────────────────────────────────────────────────────────

// ArchiveBotJob puts an ended job away, its worker's session with it.
func (a *App) ArchiveBotJob(jobID string) error {
	job, ok := bots.FindJob(a.store.Get(), strings.TrimSpace(jobID))
	if !ok {
		return fmt.Errorf("job not found")
	}
	if bots.LiveJob(job.Status) {
		return fmt.Errorf("Stop the job before archiving it.")
	}
	a.putBotJobsAway(job.BotID, []string{job.ID})
	return nil
}

// putBotJobsAway archives ended jobs of one bot and stops their agents.
func (a *App) putBotJobsAway(botID string, jobIDs []string) {
	now := time.Now()
	var sessions []string
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for _, id := range jobIDs {
			if job, ok := bots.ArchiveJob(cfg, id, now); ok && job.SessionID != "" {
				sessions = append(sessions, job.SessionID)
			}
		}
	})
	for _, sid := range sessions {
		a.removeSessionMeta(sid)
		a.stopSession(sid)
	}
	go a.sweepBotWorktrees(botID)
	a.emit("bots:changed")
	a.emit("sessions:changed")
}

// archiveBotJobs is a bot tidying up after itself: ended jobs of its own whose
// purpose is over. All or none, so a bad id is noticed.
func (a *App) archiveBotJobs(botID string, jobIDs []string) (int, error) {
	cfg := a.store.Get()
	ids := make([]string, 0, len(jobIDs))
	for _, id := range jobIDs {
		job, ok := bots.FindJob(cfg, strings.TrimSpace(id))
		if !ok || job.BotID != botID {
			return 0, fmt.Errorf("No job %q. Use bot_jobs to see yours.", id)
		}
		if bots.LiveJob(job.Status) {
			return 0, fmt.Errorf("%q has not ended. Cancel it with bot_cancel_job first.", job.Title)
		}
		ids = append(ids, job.ID)
	}
	a.putBotJobsAway(botID, ids)
	return len(ids), nil
}

// RestoreBotJob brings an archived job back, and returns its worker's session.
func (a *App) RestoreBotJob(jobID string) (string, error) {
	job, err := a.restoreBotJob(strings.TrimSpace(jobID))
	return job.SessionID, err
}

func (a *App) restoreBotJob(jobID string) (config.BotJobMeta, error) {
	archived, ok := bots.FindArchivedJob(a.store.Get(), jobID)
	if !ok {
		return config.BotJobMeta{}, errors.New("That job is no longer in the archive.")
	}
	cwd := ""
	if s := archived.Session; s != nil && !isDir(s.Cwd) {
		dir, err := a.botWorkDir(archived.BotID)
		if err != nil {
			return config.BotJobMeta{}, err
		}
		cwd = dir
	}
	var job config.BotJobMeta
	var session *config.SessionMeta
	var err error
	_ = a.store.Update(func(cfg *config.AppConfig) {
		job, session, err = bots.RestoreJob(cfg, jobID, cwd, time.Now())
	})
	if err != nil {
		return config.BotJobMeta{}, err
	}
	if session != nil {
		if session.AgentSessionID != "" && archived.Session.Cwd != session.Cwd {
			// Best effort: its agent finds the conversation where it is, too.
			_ = agentcli.RelocateHistory(sessionAdapterID(session.AdapterID, session.AgentCLI), archived.Session.Cwd, session.Cwd, session.AgentSessionID)
		}
		if a.pty != nil {
			if err := a.openSessionPTY(*session, a.usableCwd(session.Cwd, session.ProjectID)); err != nil {
				println("restore job session:", err.Error())
			}
			a.resumeSessionAgent(*session)
		}
	}
	a.emit("bots:changed")
	a.emit("sessions:changed")
	return job, nil
}

// tidyBotJobs archives what piled up past the number kept, and takes away the
// worktrees nothing uses any more.
func (a *App) tidyBotJobs(botID string) {
	if a.store == nil || botID == "" {
		return
	}
	if over := bots.OverflowJobs(a.store.Get().BotJobs, botID, a.mailroom().Untold(botID)); len(over) > 0 {
		a.putBotJobsAway(botID, over)
		return
	}
	a.sweepBotWorktrees(botID)
}
