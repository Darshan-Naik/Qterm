package main

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"qterm/internal/activity"
	"qterm/internal/agentcli"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/managed"
	"qterm/internal/project"
	"qterm/internal/sessionlaunch"
)

const (
	// moveIdleTimeout is how long a move waits for the session's turn to end
	// before giving up. Restarting mid-turn would cut a tool call in half.
	moveIdleTimeout = 10 * time.Minute
	// moveSettle lets the agent finish writing the turn down after its stop event.
	moveSettle = 750 * time.Millisecond
	// moveReadyTimeout bounds the wait for the restarted agent's first event.
	moveReadyTimeout = 20 * time.Second
)

// pendingMoves holds sessions with a move in flight, so a second request
// can't stack on the first.
var pendingMoves sync.Map

func (h *controlHost) MoveSession(caller string, args map[string]any) (any, error) {
	if h.app.store == nil || h.app.projects == nil {
		return nil, control.Fail("Control plane is not ready.")
	}
	cfg := h.app.store.Get()
	sid := argString(args, "sessionId")
	if sid == "" {
		sid = caller
	}
	isSelf := sid == caller
	meta, ok := sessionByID(cfg, sid)
	if !ok || meta.Archived {
		return nil, control.Fail(fmt.Sprintf("No session %q. Use list_sessions to see what there is.", sid))
	}
	callerMeta, _ := sessionByID(cfg, caller)
	target, err := h.movePlace(callerMeta, meta, args)
	if err != nil {
		return nil, err
	}
	if normProjectID(meta.ProjectID) == target.projectID && filepath.Clean(meta.Cwd) == target.cwd {
		who := fmt.Sprintf("Session %q is", meta.Name)
		if isSelf {
			who = "You are"
		}
		return nil, control.Fail(fmt.Sprintf("%s already in %s.", who, target.cwd))
	}
	if err := movable(cfg, meta); err != nil {
		return nil, err
	}
	if _, busy := pendingMoves.LoadOrStore(sid, struct{}{}); busy {
		return nil, control.Fail("That session is already being moved.")
	}
	instruction := oneLine(argString(args, "prompt"))

	if _, live := h.app.pty.Get(sid); !live {
		// Nothing running: only bookkeeping. The conversation resumes in the
		// new folder when the session is next opened.
		defer pendingMoves.Delete(sid)
		if agentcli.CanRelocateHistory(meta.AgentCLI) {
			if err := agentcli.RelocateHistory(meta.AgentCLI, meta.Cwd, target.cwd, meta.AgentSessionID); err != nil {
				return nil, control.Fail("That session's conversation could not be moved.")
			}
		}
		h.app.rehomeSession(sid, target)
		return map[string]any{"ok": true, "sessionId": sid, "projectId": target.projectID, "cwd": target.cwd, "moved": true}, nil
	}
	go func() {
		defer pendingMoves.Delete(sid)
		h.carryOutMove(sid, target, instruction)
	}()
	note := "The session will move when its current turn ends, then be prompted to continue."
	if isSelf {
		note = fmt.Sprintf("End your turn now. You will be restarted in %s on this conversation and prompted to continue.", target.cwd)
	}
	return map[string]any{
		"ok": true, "sessionId": sid, "projectId": target.projectID, "cwd": target.cwd,
		"moved": false, "scheduled": true, "note": note,
	}, nil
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

// movable refuses sessions whose place is fixed or whose conversation can't
// be carried.
func movable(cfg config.AppConfig, meta config.SessionMeta) error {
	for _, m := range cfg.OrchestratorMembers {
		if m.SessionID == meta.ID {
			return control.Fail("That session is on a team, so where it works is fixed by its orchestrator.")
		}
	}
	st := harnessStateOf(cfg)
	if managed.IsBotSession(st, meta.ID) || managed.IsManaged(st, meta.ID) {
		return control.Fail("That session belongs to a bot, so where it works is fixed.")
	}
	if meta.Kind != sessionlaunch.KindAgent {
		return control.Fail("Only agent sessions can move.")
	}
	if meta.AgentCLI == "" || meta.AgentSessionID == "" {
		return control.Fail("That session has no conversation to carry over yet. Use spawn_session instead.")
	}
	if sessionlaunch.NormalizeView(meta.View) == sessionlaunch.ViewChat {
		if !agentcli.CanRelocateHistory(meta.AgentCLI) {
			return control.Fail("The agent in that session can't carry its conversation to another folder. Use spawn_session to start one there instead.")
		}
		return nil
	}
	if spec, err := agentcli.Resume(meta.AgentCLI, meta.AgentSessionID); err != nil || strings.TrimSpace(spec.Command) == "" {
		return control.Fail("The agent in that session can't resume its conversation elsewhere. Use spawn_session instead.")
	}
	return nil
}

// carryOutMove waits for the turn to end, restarts the session's terminal in
// the target folder on the same conversation, and tells the agent where it is.
func (h *controlHost) carryOutMove(sid string, target spawnPlace, instruction string) {
	if h.app.isChatView(sid) {
		h.carryOutChatMove(sid, target, instruction)
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), moveIdleTimeout)
	_, idle := h.app.activity.Wait(ctx, sid, func(s activity.State) bool { return !s.Alive || !s.Busy() })
	cancel()
	if !idle {
		return
	}
	time.Sleep(moveSettle)
	if _, ok := h.app.sessionMeta(sid); !ok {
		return
	}
	// Archive then restore is the existing path that stops a session's
	// terminal and starts it again on the same id with its resume command.
	if err := h.app.ArchiveSession(sid); err != nil {
		return
	}
	if meta, ok := h.app.sessionMeta(sid); ok && agentcli.CanRelocateHistory(meta.AgentCLI) {
		// Best effort: the agent resumes it from where it is, too.
		_ = agentcli.RelocateHistory(meta.AgentCLI, meta.Cwd, target.cwd, meta.AgentSessionID)
	}
	h.app.rehomeSession(sid, target)
	restartedAt := time.Now().UnixMilli()
	if _, err := h.app.UnarchiveSession(sid); err != nil {
		return
	}
	ctx, cancel = context.WithTimeout(context.Background(), moveReadyTimeout)
	h.app.activity.Wait(ctx, sid, func(s activity.State) bool { return s.LastEventAt >= restartedAt })
	cancel()
	_ = h.app.submitPrompt(sid, movedPrompt(target.cwd, instruction))
}

func movedPrompt(path, instruction string) string {
	if instruction == "" {
		instruction = "Continue the work from here."
	}
	return fmt.Sprintf("This session has been moved: you are now running in %s. Paths from before the move point at the previous checkout. %s", path, instruction)
}

// carryOutChatMove is the same for a chat, which has no terminal to restart:
// its agent is stopped once the turn ends, and the next message starts it in
// the new place on the same conversation.
func (h *controlHost) carryOutChatMove(sid string, target spawnPlace, instruction string) {
	// Never given up on: a question to the user can hold a turn open for as long
	// as they are away. A session that closes is not working either.
	_, _ = h.app.activity.Wait(context.Background(), sid, func(s activity.State) bool { return !s.Busy() })
	time.Sleep(moveSettle)
	meta, ok := h.app.sessionMeta(sid)
	if !ok || meta.Archived {
		return
	}
	h.app.closeACP(sid)
	prompt := movedPrompt(target.cwd, instruction)
	if err := agentcli.RelocateHistory(meta.AgentCLI, meta.Cwd, target.cwd, meta.AgentSessionID); err != nil {
		prompt = fmt.Sprintf("The move to %s could not be completed, so this session stayed where it was.", target.cwd)
	} else {
		h.app.rehomeSession(sid, target)
	}
	_ = h.app.submitPrompt(sid, prompt)
}

// rehomeSession points a session's record at another project and folder.
func (a *App) rehomeSession(sid string, target spawnPlace) {
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == sid {
				cfg.Sessions[i].ProjectID = target.projectID
				cfg.Sessions[i].Cwd = target.cwd
				return
			}
		}
	})
	if a.app != nil {
		a.emit("sessions:changed")
	}
}

// oneLine keeps typed text on one line: a newline would submit early.
func oneLine(text string) string {
	return strings.Join(strings.Fields(text), " ")
}
