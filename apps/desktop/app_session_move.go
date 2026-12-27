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
	"qterm/internal/agentcli/core"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/git"
	"qterm/internal/managed"
	"qterm/internal/sessionlaunch"
)

// Moving a session to another project or worktree, conversation and all. The
// move waits for the turn to end; the agent is then started again in the new
// folder on the same conversation, and told where it is.

const (
	// moveSettle lets the agent finish writing the turn down after its stop event.
	moveSettle = 750 * time.Millisecond
	// moveReadyTimeout bounds the wait for the restarted agent's first event.
	moveReadyTimeout = 20 * time.Second
)

// pendingMoves holds sessions with a move in flight, so a second request
// can't stack on the first.
var pendingMoves sync.Map

func isMoving(sessionID string) bool {
	_, moving := pendingMoves.Load(sessionID)
	return moving
}

// moveRefusal is why a session can't be moved, nil when it can. Whether whoever
// asks may have it moved is theirs to check.
func (a *App) moveRefusal(meta config.SessionMeta) error {
	if isMoving(meta.ID) {
		return control.Fail("That session is already being moved.")
	}
	st := a.harnessState()
	if m := managed.Of(st, meta.ID); managed.IsBotSession(st, meta.ID) || (m != nil && m.Kind == "bot") {
		return control.Fail("That session belongs to a bot, so where it works is fixed.")
	}
	if meta.Kind != sessionlaunch.KindAgent {
		return control.Fail("Only agent sessions can move.")
	}
	isChat := sessionlaunch.NormalizeView(meta.View) == sessionlaunch.ViewChat
	if meta.AgentCLI == "" || (meta.AgentSessionID == "" && !(isChat && len(meta.EarlierConversations) > 0)) {
		return control.Fail("That session has no conversation to carry over yet. Use spawn_session instead.")
	}
	if !isChat && !resumesInTerminal(meta) {
		return control.Fail("The agent in that session can't resume its conversation elsewhere. Use spawn_session instead.")
	}
	return nil
}

func resumesInTerminal(meta config.SessionMeta) bool {
	spec, err := agentcli.Resume(meta.AgentCLI, meta.AgentSessionID)
	return err == nil && strings.TrimSpace(spec.Command) != ""
}

// moveSessionTo moves a session, and reports whether that waits for its turn to
// end. One that isn't running is moved there and then, and picks its
// conversation up in the new place when opened. then is what it is told to do
// once there; empty has it carry on.
func (a *App) moveSessionTo(meta config.SessionMeta, target spawnPlace, then string) (waiting bool, err error) {
	if _, busy := pendingMoves.LoadOrStore(meta.ID, struct{}{}); busy {
		return false, control.Fail("That session is already being moved.")
	}
	isChat := a.isChatView(meta.ID)
	if !a.agentIsUp(meta.ID) {
		if a.carryRecord(meta, target) {
			defer pendingMoves.Delete(meta.ID)
			if isChat {
				a.closeACP(meta.ID)
			}
			a.rehomeSession(meta.ID, target)
			return false, nil
		}
		if !isChat {
			pendingMoves.Delete(meta.ID)
			return false, control.Fail("That session's conversation could not be moved.")
		}
	}
	move := a.moveTerminal
	if isChat {
		move = a.moveChat
	}
	go func() {
		defer pendingMoves.Delete(meta.ID)
		move(meta.ID, target, oneLine(then))
	}()
	return true, nil
}

// agentIsUp reports whether a session has an agent, or a terminal, running.
func (a *App) agentIsUp(sessionID string) bool {
	if a.isChatView(sessionID) {
		return a.chatStarted(sessionID) || a.activity.State(sessionID).Busy()
	}
	if a.pty == nil {
		return false
	}
	_, live := a.pty.Get(sessionID)
	return live
}

// carryRecord files the session's conversation where its agent looks for it in
// the new folder. False when that can't be done.
func (a *App) carryRecord(meta config.SessionMeta, target spawnPlace) bool {
	cli := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	switch {
	case meta.AgentSessionID == "":
		return false
	case agentcli.CanRelocateHistory(cli):
		return agentcli.RelocateHistory(cli, meta.Cwd, target.cwd, meta.AgentSessionID) == nil
	case a.isChatView(meta.ID):
		return agentcli.ChatResumesAnywhere(cli)
	}
	return resumesInTerminal(meta)
}

// waitForTurnToEnd waits for as long as it takes: restarting mid-turn would cut
// a tool call in half, and a question to the user can hold a turn open for as
// long as they are away. A session that closes is not working either.
func (a *App) waitForTurnToEnd(sessionID string) {
	for {
		_, _ = a.activity.Wait(context.Background(), sessionID, func(s activity.State) bool { return !s.Busy() })
		time.Sleep(moveSettle)
		// What was queued may have gone in as the turn ended.
		if !a.activity.State(sessionID).Busy() {
			return
		}
	}
}

// moveTerminal restarts the session's terminal in the target folder.
func (a *App) moveTerminal(sid string, target spawnPlace, then string) {
	a.waitForTurnToEnd(sid)
	if _, ok := a.sessionMeta(sid); !ok || a.shuttingDown {
		return
	}
	// Archive then restore is the existing path that stops a session's
	// terminal and starts it again on the same id with its resume command.
	if err := a.ArchiveSession(sid); err != nil {
		return
	}
	meta, _ := a.sessionMeta(sid)
	moved := a.carryRecord(meta, target)
	if moved {
		a.rehomeSession(sid, target)
	}
	restartedAt := time.Now().UnixMilli()
	if _, err := a.UnarchiveSession(sid); err != nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), moveReadyTimeout)
	a.activity.Wait(ctx, sid, func(s activity.State) bool { return s.LastEventAt >= restartedAt })
	cancel()
	_ = a.submitPrompt(sid, arrivalPrompt(target, moved, then))
}

// moveChat is the same for a chat, which has no terminal to restart: its agent
// is stopped, and the next message starts it in the new place.
func (a *App) moveChat(sid string, target spawnPlace, then string) {
	a.waitForTurnToEnd(sid)
	meta, ok := a.sessionMeta(sid)
	if !ok || meta.Archived || a.shuttingDown {
		return
	}
	moved := a.carryRecord(meta, target)
	if moved {
		a.closeACP(sid)
		a.rehomeSession(sid, target)
	} else {
		// This agent can't pick its conversation up elsewhere: it starts a new
		// one there, handed what was said so far.
		_, err := a.moveChatToAgent(sid, agentMove{
			adapterID: sessionAdapterID(meta.AdapterID, meta.AgentCLI),
			model:     a.chat.Choices(sid).Model,
			effort:    a.chat.Choices(sid).Effort,
			to:        &target,
		})
		moved = err == nil
	}
	_ = a.submitPrompt(sid, arrivalPrompt(target, moved, then))
}

func arrivalPrompt(target spawnPlace, moved bool, then string) string {
	where := target.cwd
	if branch := git.Probe(target.cwd).Branch; branch != "" {
		where = fmt.Sprintf("%s (branch %s)", where, branch)
	}
	if !moved {
		return fmt.Sprintf("The move to %s could not be completed, so this session stayed where it was.", where)
	}
	if then == "" {
		then = "Continue the work from here."
	}
	return fmt.Sprintf("This session has been moved: you are now running in %s. Paths from before the move point at the previous checkout. %s", where, then)
}

// rehomeSession points a session's record at another project and folder.
func (a *App) rehomeSession(sid string, target spawnPlace) {
	a.updateSessionMeta(sid, func(s *config.SessionMeta) { s.ProjectID, s.Cwd = target.projectID, target.cwd })
	if a.pty != nil && a.pty.SetProject(sid, target.projectID, target.cwd) && a.isChatView(sid) {
		// The shell behind a chat goes along, for when it is opened in the terminal.
		_ = a.WriteSessionInternal(sid, " cd "+core.ShellQuote(target.cwd)+"\r")
	}
	a.emit("sessions:changed")
}

// isAt reports whether a session already works in a place.
func isAt(meta config.SessionMeta, place spawnPlace) bool {
	return normProjectID(meta.ProjectID) == place.projectID && filepath.Clean(meta.Cwd) == filepath.Clean(place.cwd)
}

// oneLine keeps typed text on one line: a newline would submit early.
func oneLine(text string) string {
	return strings.Join(strings.Fields(text), " ")
}
