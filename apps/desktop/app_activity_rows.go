package main

import (
	"strings"

	"qterm/internal/activity"
	"qterm/internal/notch"
	"qterm/internal/project"
)

// AgentActivityRow is one session entry shown in the menu-bar icon.
type AgentActivityRow = notch.Row

// AgentActivity groups live sessions by urgency: blocked on user, finished, or running.
type AgentActivity struct {
	Input   []AgentActivityRow `json:"input"`
	Done    []AgentActivityRow `json:"done"`
	Running []AgentActivityRow `json:"running"`
}

func (a *App) trayRowForSession(sessionID string) AgentActivityRow {
	name := strings.TrimSpace(a.sessionDisplayName(sessionID))
	projectName, color := "", ""
	meta, ok := a.sessionMeta(sessionID)
	if ok && a.projects != nil {
		if p, found := a.projects.Get(meta.ProjectID); found && p.ID != project.HomeID {
			projectName, color = p.Name, p.Color
		}
	}
	// A bot's own conversation wears the bot's colour.
	if ok && meta.BotID != "" {
		for _, b := range a.store.Get().Bots {
			if b.ID == meta.BotID && strings.TrimSpace(b.Color) != "" {
				color = b.Color
				break
			}
		}
	}
	if name == "" {
		name = "Session"
	}
	return AgentActivityRow{
		SessionID: sessionID,
		Name:      name,
		Project:   projectName,
		Color:     color,
	}
}

// resolvedTrayActivity groups live sessions by what they want from the user.
func (a *App) resolvedTrayActivity() AgentActivity {
	var out AgentActivity
	for _, s := range a.activity.Snapshot() {
		switch s.Bucket() {
		case activity.BucketWaiting:
			out.Input = append(out.Input, a.trayRowForSession(s.SessionID))
		case activity.BucketDone:
			out.Done = append(out.Done, a.trayRowForSession(s.SessionID))
		case activity.BucketRunning:
			out.Running = append(out.Running, a.trayRowForSession(s.SessionID))
		}
	}
	return out
}

// userActivity is resolvedTrayActivity without what is a bot's own business.
func (a *App) userActivity() AgentActivity {
	owners := a.owners()
	all := a.resolvedTrayActivity()
	mine := notch.Activity{Waiting: all.Input, Running: all.Running, Done: all.Done}.ForUser(
		owners.IsBotSession,
		func(id string) bool { _, kept := owners.Keeper(id); return kept },
		a.waitsOnApproval,
	)
	return AgentActivity{Input: mine.Waiting, Done: mine.Done, Running: mine.Running}
}

// waitsOnApproval reports whether a session is stopped on something only the
// user can settle. A question a worker asks goes to its bot instead.
func (a *App) waitsOnApproval(sessionID string) bool {
	return a.chat != nil && sessionID != "" && len(a.chat.Approvals(sessionID)) > 0
}
