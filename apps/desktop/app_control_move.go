package main

import (
	"fmt"
	"path/filepath"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/git"
	"qterm/internal/project"
)

// move_session and switch_to_worktree: an agent moving a session, usually its
// own. The moving itself is in app_session_move.go.

func (h *controlHost) MoveSession(caller string, args map[string]any) (any, error) {
	if h.app.store == nil || h.app.projects == nil {
		return nil, control.Fail("Control plane is not ready.")
	}
	sid := argString(args, "sessionId")
	if sid == "" {
		sid = caller
	}
	isSelf := sid == caller
	meta, ok := h.app.sessionMeta(sid)
	if !ok || meta.Archived {
		return nil, control.Fail(fmt.Sprintf("No session %q. Use list_sessions to see what there is.", sid))
	}
	callerMeta, _ := h.app.sessionMeta(caller)
	target, err := h.movePlace(callerMeta, meta, args)
	if err != nil {
		return nil, err
	}
	if isAt(meta, target) {
		who := fmt.Sprintf("Session %q is", meta.Name)
		if isSelf {
			who = "You are"
		}
		return nil, control.Fail(fmt.Sprintf("%s already in %s.", who, target.cwd))
	}
	if err := h.mayMove(caller, meta); err != nil {
		return nil, err
	}
	waiting, err := h.app.moveWithTeam(caller, meta, target, argString(args, "prompt"))
	if err != nil {
		return nil, err
	}
	out := map[string]any{"ok": true, "sessionId": sid, "projectId": target.projectID, "cwd": target.cwd, "moved": !waiting}
	if waiting {
		out["scheduled"] = true
		out["note"] = "The session will move when its current turn ends, then be prompted to continue."
		if isSelf {
			out["note"] = endTurnToMove(target)
		}
	}
	return out, nil
}

// SwitchToWorktree moves the caller onto a branch of its own.
func (h *controlHost) SwitchToWorktree(caller string, args map[string]any) (any, error) {
	branch := git.NormalizeBranchName(argString(args, "branch"))
	if branch == "" {
		return nil, control.Fail("Need a branch.")
	}
	meta, ok := h.app.sessionMeta(caller)
	if !ok {
		return nil, control.Fail("Control plane is not ready.")
	}
	if err := h.mayMove(caller, meta); err != nil {
		return nil, err
	}
	target, err := h.app.checkoutOf(caller, meta.ProjectID, branch)
	if err != nil {
		return nil, err
	}
	if isAt(meta, target) {
		return nil, control.Fail(fmt.Sprintf("You are already on %q.", branch))
	}
	leftBehind := git.Probe(meta.Cwd).Dirty
	if _, err := h.app.moveWithTeam(caller, meta, target, argString(args, "prompt")); err != nil {
		return nil, err
	}
	out := map[string]any{
		"ok": true, "branch": branch, "projectId": target.projectID, "cwd": target.cwd, "note": endTurnToMove(target),
	}
	if leftBehind {
		out["uncommittedLeftBehind"] = true
		out["uncommittedNote"] = fmt.Sprintf("Uncommitted changes stay in %s. If you need them, bring them over with git from the new checkout.", meta.Cwd)
	}
	return out, nil
}

func endTurnToMove(target spawnPlace) string {
	return fmt.Sprintf("End your turn now. You will be restarted in %s on this conversation and prompted to continue.", target.cwd)
}

// mayMove refuses a session whose place isn't the asking agent's to change: a
// team member's is its own and its lead's.
func (h *controlHost) mayMove(caller string, meta config.SessionMeta) error {
	if err := h.stillOnTeam(meta.ID); err != nil {
		return err
	}
	if m := h.app.SessionManager(meta.ID); m != nil && m.Kind == "orchestrator" && meta.ID != caller && m.OwnerSessionID != caller {
		return control.Fail(fmt.Sprintf("%q is on a team, so where it works is up to it and its lead. Ask %s.", meta.Name, m.OwnerName))
	}
	return h.app.moveRefusal(meta)
}

// movePlace is where a move goes: a project's own folder, or a folder in one,
// such as a worktree. A folder named without its project says which by itself.
func (h *controlHost) movePlace(caller, moving config.SessionMeta, args map[string]any) (spawnPlace, error) {
	projectID, cwd := argString(args, "projectId"), argString(args, "cwd")
	if projectID == "" && cwd == "" {
		return spawnPlace{}, control.Fail("Need somewhere to move to: a projectId, a cwd, or both.")
	}
	if cwd != "" {
		cwd = expandFolder(caller.Cwd, cwd)
		if projectID == "" {
			projectID = moving.ProjectID
			if p, ok := h.app.projectOfWorktree(cwd); ok {
				projectID = p.ID
			} else if id, _, ok := h.app.findProjectByPath(cwd); ok {
				projectID = id
			}
		}
	}
	place, err := h.spawnPlace(caller, map[string]any{"projectId": normProjectID(projectID), "cwd": cwd})
	if err != nil {
		return spawnPlace{}, err
	}
	if place.cwd == "" {
		p, _ := h.app.projects.Get(place.projectID)
		if place.projectID != project.HomeID && !isDir(p.Path) {
			return spawnPlace{}, control.Fail(fmt.Sprintf("The folder of %q is not there any more.", p.Name))
		}
		place.cwd = filepath.Clean(h.app.usableCwd(p.Path, place.projectID))
	}
	return place, nil
}
