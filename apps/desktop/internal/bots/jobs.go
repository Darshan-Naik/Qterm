package bots

import (
	"cmp"
	"errors"
	"fmt"
	"slices"
	"time"

	"qterm/internal/config"
	"qterm/internal/project"
)

// What happens to a job on record. Every function here changes only the config
// it is given; stopping a worker and telling its bot are the caller's.

const (
	// EndedJobsKept is the most ended jobs that pile up under a bot. Putting
	// them away is the bot's to do, as it knows which are over: this is only
	// for when it doesn't.
	EndedJobsKept = 20
	// ArchivedJobsKept is per bot. An older one's conversation is still in the
	// agent's own history.
	ArchivedJobsKept = 50
)

const interruptedResult = "Interrupted: the app closed during this job."

// FindJob is a job on a bot's list.
func FindJob(cfg config.AppConfig, jobID string) (config.BotJobMeta, bool) {
	i := slices.IndexFunc(cfg.BotJobs, func(j config.BotJobMeta) bool { return j.ID == jobID })
	if i < 0 {
		return config.BotJobMeta{}, false
	}
	return cfg.BotJobs[i], true
}

// FindArchivedJob is a job a bot, or the user, put away.
func FindArchivedJob(cfg config.AppConfig, jobID string) (config.ArchivedBotJobMeta, bool) {
	i := slices.IndexFunc(cfg.ArchivedBotJobs, func(j config.ArchivedBotJobMeta) bool { return j.ID == jobID })
	if i < 0 {
		return config.ArchivedBotJobMeta{}, false
	}
	return cfg.ArchivedBotJobs[i], true
}

// UpdateJob edits one job in place, and reports whether it was there.
func UpdateJob(cfg *config.AppConfig, jobID string, edit func(*config.BotJobMeta)) bool {
	for i := range cfg.BotJobs {
		if cfg.BotJobs[i].ID == jobID {
			edit(&cfg.BotJobs[i])
			return true
		}
	}
	return false
}

// RemoveJob takes a job off its bot's list for good.
func RemoveJob(cfg *config.AppConfig, jobID string) {
	cfg.BotJobs = withoutJobs(cfg.BotJobs, func(j config.BotJobMeta) bool { return j.ID == jobID })
}

// ArchiveJob moves an ended job, with its worker's session, onto the archived
// list. False when there is no such job or it hasn't ended.
func ArchiveJob(cfg *config.AppConfig, jobID string, now time.Time) (config.BotJobMeta, bool) {
	job, ok := FindJob(*cfg, jobID)
	if !ok || LiveJob(job.Status) {
		return config.BotJobMeta{}, false
	}
	archived := config.ArchivedBotJobMeta{BotJobMeta: job, ArchivedAt: now.UnixMilli()}
	if i := slices.IndexFunc(cfg.Sessions, func(s config.SessionMeta) bool { return s.ID == job.SessionID }); i >= 0 {
		session := cfg.Sessions[i]
		archived.Session = &session
	}
	kept := 0
	next := []config.ArchivedBotJobMeta{archived}
	for _, j := range cfg.ArchivedBotJobs {
		if j.BotID == job.BotID {
			if kept++; kept >= ArchivedJobsKept {
				continue
			}
		}
		next = append(next, j)
	}
	cfg.ArchivedBotJobs = next
	RemoveJob(cfg, jobID)
	return job, true
}

// RestoreJob puts an archived job back among its bot's, its worker's session
// with it. cwd is where the worker carries on when its folder is gone; "" is
// where it was.
func RestoreJob(cfg *config.AppConfig, jobID, cwd string, now time.Time) (config.BotJobMeta, *config.SessionMeta, error) {
	archived, ok := FindArchivedJob(*cfg, jobID)
	if !ok {
		return config.BotJobMeta{}, nil, errors.New("That job is no longer in the archive.")
	}
	session := archived.Session
	if session != nil && session.AgentSessionID != "" {
		for _, s := range cfg.Sessions {
			if s.AgentSessionID == session.AgentSessionID {
				return config.BotJobMeta{}, nil, errors.New("Its conversation was already reopened from history as a session of its own.")
			}
		}
	}
	job := archived.BotJobMeta
	job.RestoredAt = now.UnixMilli()
	if session != nil {
		back := *session
		if cwd != "" && cwd != back.Cwd {
			back.Cwd = cwd
		}
		session = &back
	} else {
		job.SessionID = ""
	}
	next := make([]config.ArchivedBotJobMeta, 0, len(cfg.ArchivedBotJobs))
	for _, j := range cfg.ArchivedBotJobs {
		if j.ID != jobID {
			next = append(next, j)
		}
	}
	cfg.ArchivedBotJobs = next
	// The job first: the lock on its session is looked up through it.
	cfg.BotJobs = append(cfg.BotJobs, job)
	if session != nil {
		cfg.Sessions = append(cfg.Sessions, *session)
	}
	return job, session, nil
}

// OverflowJobs are a bot's ended jobs past the number kept, oldest first to
// go. One in untold has an end the bot hasn't heard yet, so it isn't over.
func OverflowJobs(jobs []config.BotJobMeta, botID string, untold map[string]bool) []string {
	var ended []config.BotJobMeta
	for _, j := range jobs {
		if j.BotID == botID && !LiveJob(j.Status) && !untold[j.ID] {
			ended = append(ended, j)
		}
	}
	slices.SortStableFunc(ended, func(a, b config.BotJobMeta) int {
		return cmp.Compare(settledAt(b), settledAt(a))
	})
	var out []string
	for i := EndedJobsKept; i < len(ended); i++ {
		out = append(out, ended[i].ID)
	}
	return out
}

func settledAt(j config.BotJobMeta) int64 {
	at := j.EndedAt
	if at == 0 {
		at = j.CreatedAt.UnixMilli()
	}
	return max(at, j.RestoredAt)
}

// SettleAtLaunch puts right what the last run of the app left behind: a worker
// that was mid-job went down with it, and a job whose bot is gone has nobody
// to report to. Reports whether anything changed.
func SettleAtLaunch(cfg *config.AppConfig, now time.Time) bool {
	hasBot := map[string]bool{}
	for _, b := range cfg.Bots {
		hasBot[b.ID] = true
	}
	changed := false
	if slices.ContainsFunc(cfg.BotJobs, func(j config.BotJobMeta) bool { return !hasBot[j.BotID] }) {
		cfg.BotJobs = withoutJobs(cfg.BotJobs, func(j config.BotJobMeta) bool { return !hasBot[j.BotID] })
		changed = true
	}
	for i := range cfg.Sessions {
		// What a bot ran in a project is the user's once the bot is gone.
		if r := cfg.Sessions[i].BotRun; r != nil && !hasBot[r.BotID] {
			cfg.Sessions[i].BotRun = nil
			changed = true
		}
	}
	for i := range cfg.BotJobs {
		j := &cfg.BotJobs[i]
		if !LiveJob(j.Status) {
			continue
		}
		j.Status = JobFailed
		j.Question = ""
		j.Result = interruptedResult
		j.EndedAt = now.UnixMilli()
		changed = true
	}
	if slices.ContainsFunc(cfg.ArchivedBotJobs, func(j config.ArchivedBotJobMeta) bool { return !hasBot[j.BotID] }) {
		next := make([]config.ArchivedBotJobMeta, 0, len(cfg.ArchivedBotJobs))
		for _, j := range cfg.ArchivedBotJobs {
			if hasBot[j.BotID] {
				next = append(next, j)
			}
		}
		cfg.ArchivedBotJobs = next
		changed = true
	}
	return changed
}

// RemoveBot takes a bot and its whole record off the config. It returns the bot
// and the sessions of its workers, for the caller to close. What it ran in
// projects is the user's from here on.
func RemoveBot(cfg *config.AppConfig, botID string) (config.BotMeta, []string, error) {
	i := slices.IndexFunc(cfg.Bots, func(b config.BotMeta) bool { return b.ID == botID })
	if i < 0 {
		return config.BotMeta{}, nil, fmt.Errorf("bot not found")
	}
	bot := cfg.Bots[i]
	cfg.Bots = slices.Delete(slices.Clone(cfg.Bots), i, i+1)
	var workers []string
	for _, j := range cfg.BotJobs {
		if j.BotID == botID && j.SessionID != "" {
			workers = append(workers, j.SessionID)
		}
	}
	dropJobs(cfg, func(j config.BotJobMeta) bool { return j.BotID == botID })
	for i := range cfg.Sessions {
		if r := cfg.Sessions[i].BotRun; r != nil && r.BotID == botID {
			cfg.Sessions[i].BotRun = nil
		}
	}
	return bot, workers, nil
}

// RemoveProject keeps the jobs that were about a project, archived ones too:
// they are the bot's, whatever they were about.
func RemoveProject(cfg *config.AppConfig, projectID string) {
	aboutNone := func(j *config.BotJobMeta) {
		if j.ProjectID == projectID {
			j.ProjectID, j.Cwd = project.HomeID, ""
		}
	}
	for i := range cfg.BotJobs {
		aboutNone(&cfg.BotJobs[i])
	}
	for i := range cfg.ArchivedBotJobs {
		aboutNone(&cfg.ArchivedBotJobs[i].BotJobMeta)
	}
}

// dropJobs takes the jobs drop picks off the record, archived or not.
func dropJobs(cfg *config.AppConfig, drop func(config.BotJobMeta) bool) {
	cfg.BotJobs = withoutJobs(cfg.BotJobs, drop)
	next := make([]config.ArchivedBotJobMeta, 0, len(cfg.ArchivedBotJobs))
	for _, j := range cfg.ArchivedBotJobs {
		if !drop(j.BotJobMeta) {
			next = append(next, j)
		}
	}
	cfg.ArchivedBotJobs = next
}

// withoutJobs is a new list without the jobs drop picks.
func withoutJobs(jobs []config.BotJobMeta, drop func(config.BotJobMeta) bool) []config.BotJobMeta {
	out := make([]config.BotJobMeta, 0, len(jobs))
	for _, j := range jobs {
		if !drop(j) {
			out = append(out, j)
		}
	}
	return out
}

// HiddenWorktrees are the checkouts bots made that hold nothing of the user's:
// scratch space the app takes away again, so lists of worktrees leave them out.
//
// One comes into view as soon as the user has a session in it, theirs from the
// start or taken over: one that isn't kept by a bot. So does one the clean-up gave up on, with uncommitted
// work in it: it leaves its bot's list and is the user's to deal with.
func HiddenWorktrees(cfg config.AppConfig, kept func(sessionID string) bool) map[string]bool {
	hidden := map[string]bool{}
	for _, b := range cfg.Bots {
		for _, path := range b.WorktreeIDs {
			hidden[path] = true
		}
	}
	if len(hidden) == 0 {
		return hidden
	}
	for _, s := range cfg.Sessions {
		if !s.Archived && s.Kind == "agent" && !kept(s.ID) {
			delete(hidden, s.Cwd)
		}
	}
	for _, o := range cfg.Orchestrators {
		if o.ArchivedAt == 0 && o.Cwd != "" && !kept(o.LeadSessionID) {
			delete(hidden, o.Cwd)
		}
	}
	return hidden
}
