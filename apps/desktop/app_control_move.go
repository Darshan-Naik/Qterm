package main

import (
	"fmt"
	"strings"
	"sync"
	"time"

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
	c := h.caller(caller)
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
	if !isSelf {
		if err := mayDrive(cfg, c, sid); err != nil {
			return nil, err
		}
	}
	targetID := argString(args, "projectId")
	if targetID == "" {
		return nil, control.Fail("Need a project id.")
	}
	target, ok := h.app.projects.Get(targetID)
	if !ok || targetID == project.HomeID || strings.TrimSpace(target.Path) == "" {
		return nil, control.Fail(fmt.Sprintf("No project %q. Use list_projects to see what there is.", targetID))
	}
	if normProjectID(meta.ProjectID) == targetID {
		who := fmt.Sprintf("Session %q is", meta.Name)
		if isSelf {
			who = "You are"
		}
		return nil, control.Fail(fmt.Sprintf("%s already in %q.", who, target.Name))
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
		h.app.rehomeSession(sid, target)
		return map[string]any{"ok": true, "sessionId": sid, "projectId": targetID, "moved": true}, nil
	}
	go func() {
		defer pendingMoves.Delete(sid)
		h.carryOutMove(sid, target, instruction)
	}()
	note := "The session will move when its current turn ends, then be prompted to continue."
	if isSelf {
		note = fmt.Sprintf("End your turn now. You will be restarted in %s on this conversation and prompted to continue.", target.Path)
	}
	return map[string]any{
		"ok": true, "sessionId": sid, "projectId": targetID,
		"moved": false, "scheduled": true, "note": note,
	}, nil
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
	if sessionlaunch.NormalizeView(meta.View) == sessionlaunch.ViewChat {
		return control.Fail("A chat-view session can't move yet. Use spawn_session to start one there instead.")
	}
	if meta.AgentCLI == "" || meta.AgentSessionID == "" {
		return control.Fail("That session has no conversation to carry over yet. Use spawn_session instead.")
	}
	if spec, err := agentcli.Resume(meta.AgentCLI, meta.AgentSessionID); err != nil || strings.TrimSpace(spec.Command) == "" {
		return control.Fail("The agent in that session can't resume its conversation elsewhere. Use spawn_session instead.")
	}
	return nil
}

// carryOutMove waits for the turn to end, restarts the session's terminal in
// the target folder on the same conversation, and tells the agent where it is.
func (h *controlHost) carryOutMove(sid string, target config.ProjectMeta, instruction string) {
	if h.app.status != nil {
		base := h.app.status.Snapshot(sid)
		if base.Working || base.AwaitingInput {
			if _, ok := h.app.status.WaitForChange(sid, base, "idle", moveIdleTimeout); !ok {
				if _, live := h.app.pty.Get(sid); live {
					return
				}
			}
		}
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
	h.app.rehomeSession(sid, target)
	restartedAt := time.Now().UnixMilli()
	if _, err := h.app.UnarchiveSession(sid); err != nil {
		return
	}
	if h.app.status != nil {
		deadline := time.Now().Add(moveReadyTimeout)
		for {
			cur := h.app.status.Snapshot(sid)
			remain := time.Until(deadline)
			if cur.LastEventAt >= restartedAt || remain <= 0 {
				break
			}
			h.app.status.WaitForChange(sid, cur, "", remain)
		}
	}
	prompt := fmt.Sprintf("This session has been moved: you are now running in %s. Paths from before the move point at the previous checkout. ", target.Path)
	if instruction != "" {
		prompt += instruction
	} else {
		prompt += "Continue the work from here."
	}
	_ = h.app.submitPrompt(sid, prompt)
}

// rehomeSession points a session's record at another project and folder.
func (a *App) rehomeSession(sid string, target config.ProjectMeta) {
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == sid {
				cfg.Sessions[i].ProjectID = target.ID
				cfg.Sessions[i].Cwd = target.Path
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
