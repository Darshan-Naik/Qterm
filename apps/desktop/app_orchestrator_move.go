package main

import (
	"fmt"
	"path/filepath"

	"qterm/internal/config"
	"qterm/internal/git"
	"qterm/internal/orchestrators"
)

// teamMovedPrompt is what a member taken along by its lead does on arrival. It
// may have been done, or waiting on someone.
const teamMovedPrompt = "Your lead moved the whole team here. If you were in the middle of something, carry on with it; otherwise wait until someone needs you."

// moveWithTeam moves a session that may be on a team, for the session by. A lead
// takes the team along: they share its checkout, and one left behind would be
// working on code nobody looks at. Any other member moves alone, to keep its
// edits to itself, and its lead is told where to find them.
func (a *App) moveWithTeam(by string, meta config.SessionMeta, target spawnPlace, then string) (waiting bool, err error) {
	waiting, err = a.moveSessionTo(meta, target, then)
	o, seat, onTeam := a.orchestratorSeat(meta.ID)
	if err != nil || !onTeam {
		return waiting, err
	}
	where := target.cwd
	if branch := git.Probe(target.cwd).Branch; branch != "" {
		where = fmt.Sprintf("branch %s, at %s", branch, where)
	}
	seats := a.orchestratorSeats(o.ID)

	if !isLeadSeat(seat) {
		if lead, ok := leadSeat(seats); ok && lead.SessionID != by {
			a.tellSeat(o.ID, orchestrators.MessageKindNote, &seat, lead,
				fmt.Sprintf("I moved my work to a checkout of its own: %s. My changes are there until someone merges that branch.", where))
		}
		return waiting, nil
	}

	// Whoever is hired from here on starts there too.
	cwd := a.worktreeOnly(target)
	a.updateOrchestrator(o.ID, func(t *config.OrchestratorMeta) { t.ProjectID, t.Cwd = target.projectID, cwd })
	from := spawnPlace{projectID: normProjectID(meta.ProjectID), cwd: meta.Cwd}
	for _, m := range seats {
		theirs, ok := a.sessionMeta(m.SessionID)
		// One that has gone to a checkout of its own stays there.
		if !ok || m.SessionID == meta.ID || m.State == orchestrators.MemberDismissed || !isAt(theirs, from) {
			continue
		}
		if _, err := a.moveSessionTo(theirs, target, teamMovedPrompt); err != nil {
			println("move team member:", err.Error())
		}
	}
	a.logOrchestrator(o.ID, orchestrators.MessageKindNote, &seat, nil, fmt.Sprintf("%s moved the team to %s.", memberLabel(seat), where), nil)
	a.emit("orchestrators:changed")
	return waiting, nil
}

// worktreeOnly is a place's folder as an orchestrator keeps it: empty for the
// project's own.
func (a *App) worktreeOnly(place spawnPlace) string {
	if a.projects != nil {
		if p, ok := a.projects.Get(place.projectID); ok && filepath.Clean(p.Path) == filepath.Clean(place.cwd) {
			return ""
		}
	}
	return place.cwd
}
