package main

import (
	"fmt"
	"time"

	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/orchestrators"
	"qterm/internal/sessionlaunch"
)

// Sessions a usage limit stopped, carried on once it resets.
//
// Which ones, and when, is on the session itself, so it survives the app
// closing: one whose time came meanwhile goes on at the next launch. One slow
// clock looks for what is due rather than a timer each, which a sleeping Mac
// would leave wrong.

const (
	limitTick = 20 * time.Second
	// limitSlack: the agent's service and this clock don't agree to the second.
	limitSlack = 45 * time.Second
	// limitSettle is how long after a launch or a wake before any agent starts.
	limitSettle = 45 * time.Second
	// limitStagger: several sessions share the plan that ran out, and started
	// together would all ask at the same instant.
	limitStagger = 3 * time.Second
)

func (a *App) runLimitClock() {
	settled := time.Now().Add(limitSettle)
	last := wallNow()
	tick := time.NewTicker(limitTick)
	defer tick.Stop()
	for range tick.C {
		if a.shuttingDown {
			return
		}
		now := wallNow()
		if now.Sub(last) > 2*limitTick {
			settled = now.Add(limitSettle) // the Mac was asleep
		}
		last = now
		if now.Before(settled) {
			continue
		}
		for i, id := range a.limitsDue(now) {
			time.AfterFunc(time.Duration(i)*limitStagger, func() { a.resumeIfDue(id) })
		}
	}
}

// wallNow leaves out the monotonic clock, which stands still while the Mac sleeps.
func wallNow() time.Time { return time.Now().Round(0) }

// limitsDue are the sessions whose limit has reset. One with nothing to go back
// to any more is let go of.
func (a *App) limitsDue(now time.Time) []string {
	cfg := a.store.Get()
	var due []string
	for _, s := range cfg.Sessions {
		// Not while another agent is picked to take over: that is up to the user's
		// next message, and picking this one again lets it carry on.
		if s.LimitResume == nil || s.NextAgent != nil || s.Archived || now.Before(time.UnixMilli(s.LimitResume.At).Add(limitSlack)) {
			continue
		}
		if !a.mayCarryOn(s) {
			_ = a.chat.SetAutoContinue(s.ID, s.LimitResume.ItemID, false)
			continue
		}
		due = append(due, s.ID)
	}
	return due
}

// mayCarryOn reports whether a session's work is still wanted.
func (a *App) mayCarryOn(meta config.SessionMeta) bool {
	if sessionlaunch.NormalizeView(meta.View) != sessionlaunch.ViewChat {
		return false
	}
	if job, _, ok := a.jobForSession(meta.ID); ok {
		return bots.LiveJob(job.Status)
	}
	if o, seat, ok := a.orchestratorSeat(meta.ID); ok {
		if seat.State == orchestrators.MemberDismissed {
			return false
		}
		// The user pausing it lets go of every wait, so one still there on a
		// paused orchestrator is from before the app closed on it. The lead going
		// on picks it up again.
		return o.Status == orchestrators.StatusActive || o.Status == orchestrators.StatusAwaitingApproval ||
			o.Status == orchestrators.StatusPaused && isLeadSeat(seat)
	}
	return true
}

// resumeIfDue looks again: its turn to start may have come after the user, or
// an earlier look, took it up.
func (a *App) resumeIfDue(sessionID string) {
	meta, ok := a.sessionMeta(sessionID)
	if !ok || a.shuttingDown || meta.LimitResume == nil || time.Now().UnixMilli() < meta.LimitResume.At {
		return
	}
	if err := a.resumeAfterLimit(sessionID); err != nil {
		println("resume after limit:", err.Error())
	}
}

func (a *App) resumeAfterLimit(sessionID string) error {
	// After a restart the conversation isn't here yet, and what to say depends
	// on how it ended.
	a.loadChatHistory(sessionID)
	if o, seat, ok := a.orchestratorSeat(sessionID); ok && isLeadSeat(seat) {
		a.unpauseOrchestrator(o, "Resumed: the lead's usage limit has reset.")
	}
	return a.chat.ResumeAfterLimit(sessionID)
}

// ChatResumeNow has a session waiting for a usage limit try again now: credits
// were bought, or the plan changed.
func (a *App) ChatResumeNow(sessionID string) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardChatUser(sessionID); err != nil {
		return err
	}
	return shownInChat(a.resumeAfterLimit(sessionID))
}

// limitLifted: the limit went before its time (the user bought more), so nobody
// else waiting on that account has to sit it out either.
func (a *App) limitLifted(adapterID, account string) {
	now := time.Now().Add(-limitSlack)
	for _, s := range a.store.Get().Sessions {
		if s.LimitResume != nil && sessionAdapterID(s.AdapterID, s.AgentCLI) == adapterID && a.accountOf(s) == account {
			a.chat.HurryLimitWait(s.ID, now)
		}
	}
}

// limitKeeper keeps a chat's wait on its session.
func (a *App) limitKeeper() chat.LimitKeeper {
	return chat.LimitKeeper{
		Load: func(sessionID string) *chat.LimitWait {
			meta, ok := a.sessionMeta(sessionID)
			if !ok || meta.LimitResume == nil {
				return nil
			}
			return &chat.LimitWait{At: meta.LimitResume.At, ItemID: meta.LimitResume.ItemID}
		},
		Save: func(sessionID string, wait *chat.LimitWait) {
			a.updateSessionMeta(sessionID, func(s *config.SessionMeta) {
				s.LimitResume = nil
				if wait != nil {
					s.LimitResume = &config.LimitResume{At: wait.At, ItemID: wait.ItemID}
				}
			})
			// Not from here: the chat engine is waiting on this call.
			go a.emit("sessions:changed")
		},
	}
}

// updateSessionMeta edits one session's record. False when it is gone.
func (a *App) updateSessionMeta(sessionID string, edit func(*config.SessionMeta)) bool {
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == sessionID {
				edit(&cfg.Sessions[i])
				found = true
				return
			}
		}
	})
	return found
}

// SaveResumeAfterLimit sets whether every chat a usage limit stopped carries on
// when it resets.
func (a *App) SaveResumeAfterLimit(on bool) error {
	if a.store == nil {
		return errAppNotReady()
	}
	return a.updateSetting(func(cfg *config.AppConfig) { cfg.ResumeAfterLimit = on })
}
