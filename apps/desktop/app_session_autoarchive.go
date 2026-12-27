package main

import (
	"time"

	"qterm/internal/config"
	"qterm/internal/managed"
)

const (
	// autoArchiveAfter is how long a session sits quiet before the sweep
	// archives it.
	autoArchiveAfter = 5 * 24 * time.Hour
	// idleSweepEvery is how often the sweep looks.
	idleSweepEvery = time.Hour
	// activityStampEvery bounds config writes from a busy agent: the stamp
	// only needs to be right to the minute.
	activityStampEvery = time.Minute
)

// noteAgentActivity stamps a session's last-active time from real agent
// activity, at most once a minute.
func (a *App) noteAgentActivity(sessionID string) {
	if a.store == nil || sessionID == "" {
		return
	}
	now := time.Now().UnixMilli()
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.Archived || now-meta.LastActiveAt < activityStampEvery.Milliseconds() {
		return
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == sessionID {
				cfg.Sessions[i].LastActiveAt = now
				return
			}
		}
	})
}

// idleCandidate is what the sweep needs to know about one live session.
type idleCandidate struct {
	meta   config.SessionMeta
	locked bool // an orchestrator's or a bot's
	inUse  bool // open in a pane, or with something unfinished in it
}

// idleSessions picks the sessions quiet for longer than autoArchiveAfter.
// Never: pinned ones (the user keeps them in view), the most recently active
// one, an orchestrator's or bot's, one open in a pane or whose agent is working.
// A session with no stamp yet isn't judged; the sweep stamps it, so it gets
// the full grace period from then.
func idleSessions(list []idleCandidate, now time.Time) []string {
	latestID, latestAt := "", int64(-1)
	for _, c := range list {
		if at := c.meta.LastActiveAt; at > latestAt {
			latestID, latestAt = c.meta.ID, at
		}
	}
	cutoff := now.Add(-autoArchiveAfter).UnixMilli()
	var out []string
	for _, c := range list {
		at := c.meta.LastActiveAt
		if at == 0 || at >= cutoff || c.meta.Pinned || c.meta.ID == latestID || c.meta.BotID != "" || c.locked || c.inUse {
			continue
		}
		out = append(out, c.meta.ID)
	}
	return out
}

// layoutSessionIDs is every session open in a pane, in any project's layout.
func layoutSessionIDs(cfg config.AppConfig) map[string]bool {
	out := map[string]bool{}
	var walk func(n config.SplitNode)
	walk = func(n config.SplitNode) {
		if n.SessionID != "" {
			out[n.SessionID] = true
		}
		for _, t := range n.Tabs {
			out[t] = true
		}
		for _, c := range n.Children {
			walk(c)
		}
	}
	for _, l := range cfg.Layouts {
		walk(l)
	}
	return out
}

// sweepIdleSessions archives every session that has gone quiet.
func (a *App) sweepIdleSessions(now time.Time) {
	if a.store == nil || a.shuttingDown {
		return
	}
	a.seedActivityStamps(now)
	cfg := a.store.Get()
	st := a.harnessState()
	open := layoutSessionIDs(cfg)
	list := make([]idleCandidate, 0, len(cfg.Sessions))
	for _, meta := range cfg.Sessions {
		if meta.Archived || meta.CreatedBy == createdByTerminalPanel {
			continue
		}
		list = append(list, idleCandidate{
			meta:   meta,
			locked: managed.IsManaged(st, meta.ID) || managed.IsBotSession(st, meta.ID),
			inUse:  open[meta.ID] || a.activity.Unfinished(meta.ID) || meta.ID == a.focusedSession(),
		})
	}
	for _, id := range idleSessions(list, now) {
		_ = a.ArchiveSession(id)
	}
}

// seedActivityStamps starts the clock on live sessions that have none yet.
func (a *App) seedActivityStamps(now time.Time) {
	missing := false
	for _, meta := range a.store.Get().Sessions {
		if !meta.Archived && meta.LastActiveAt == 0 {
			missing = true
			break
		}
	}
	if !missing {
		return
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if !cfg.Sessions[i].Archived && cfg.Sessions[i].LastActiveAt == 0 {
				cfg.Sessions[i].LastActiveAt = now.UnixMilli()
			}
		}
	})
}

// runIdleSweep looks once soon after launch, then hourly.
func (a *App) runIdleSweep() {
	time.Sleep(2 * time.Minute)
	for !a.shuttingDown {
		a.sweepIdleSessions(time.Now())
		time.Sleep(idleSweepEvery)
	}
}
