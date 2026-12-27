package main

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"qterm/internal/activity"
	"qterm/internal/agentpick"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/delegation"
	"qterm/internal/mdtext"
	"qterm/internal/sessionlaunch"
)

// Delegation: a session handing a piece of work to another agent, which may be a
// different one on a different model, and being told what came of it.
//
// A delegated task is an ordinary sub-session with the task on it: the user can
// open it, read it and talk to it. What makes it a task is that it answers to
// the session that gave it. When its turn ends, its last message goes back there
// as a message, which also wakes that session if it had stopped, so nobody polls.

const (
	// taskMaxDepth: a task's agent may delegate too, but not without end.
	taskMaxDepth = 3
	// taskSettle tells a turn's end from whatever follows on its heels: a queued
	// message, a failure being looked into.
	taskSettle       = 1500 * time.Millisecond
	taskSummaryMax   = 200
	reassignStopWait = 5 * time.Second
)

// taskTimers holds the finished turns being given a moment.
type taskTimers struct {
	mu     sync.Mutex
	timers map[string]*time.Timer
	delay  time.Duration // overrides taskSettle (tests)
}

func (t *taskTimers) settle() time.Duration {
	if t.delay > 0 {
		return t.delay
	}
	return taskSettle
}

type taskInput struct {
	From  config.SessionMeta
	Task  string
	Title string
	Pick  agentpick.Pick
	Place spawnPlace
}

// delegateTask starts an agent on a task. The error is for the agent that asked.
func (a *App) delegateTask(in taskInput) (SessionDTO, error) {
	dto, err := a.createAgentSessionWarm(sessionlaunch.Spec{
		ProjectID: in.Place.projectID,
		Cwd:       in.Place.cwd,
		Name:      in.Title,
		NameFixed: true, // named for the work; the title its agent makes up would lose that
		AdapterID: in.Pick.AdapterID,
		View:      sessionlaunch.ViewChat,
		ParentID:  in.From.ID,
		CreatedBy: createdByAgent,
		Delegated: &config.DelegatedTask{By: in.From.ID, Status: delegation.Working, StartedAt: time.Now().UnixMilli()},
	}, false)
	if err != nil {
		return SessionDTO{}, err
	}
	pick := a.withUsual(in.Pick)
	a.applyChatChoices(dto.ID, pick.Model, pick.Effort, a.workMode(in.From, pick.AdapterID))
	go func() { _ = a.submitPrompt(dto.ID, delegation.FormatTask(in.From.Name, in.From.ID, in.Task)) }()
	return dto, nil
}

// withUsual fills in the model and effort the user last chose for an agent where
// a pick leaves them open.
func (a *App) withUsual(pick agentpick.Pick) agentpick.Pick {
	usual := a.store.Get().ChatDefaults[pick.AdapterID]
	if pick.Model == "" {
		pick.Model = usual.Model
		if pick.Effort == "" {
			pick.Effort = usual.Effort
		}
	}
	return pick
}

// taskRefusal is why a session may not hand a task to an agent, nil when it may.
func (a *App) taskRefusal(from config.SessionMeta, adapterID string) error {
	if a.taskDepth(from) >= taskMaxDepth {
		return fmt.Errorf("This task is already several delegations deep. Do the work yourself.")
	}
	if problem := a.agentProblem(adapterID); problem != "" {
		return fmt.Errorf("%s can't take work right now: %s. Pick another agent (list_agents).", agentName(adapterID), problem)
	}
	return a.exceedsMode(adapterID, a.workMode(from, adapterID))
}

func (a *App) taskDepth(meta config.SessionMeta) int {
	depth := 0
	for meta.Delegated != nil && depth <= taskMaxDepth {
		depth++
		next, ok := a.sessionMeta(meta.Delegated.By)
		if !ok {
			break
		}
		meta = next
	}
	return depth
}

// openTask is a session still at work for whoever delegated to it.
func (a *App) openTask(sessionID string) (config.SessionMeta, bool) {
	meta, ok := a.sessionMeta(sessionID)
	return meta, ok && meta.Delegated != nil && meta.Delegated.Status == delegation.Working
}

// hasOpenTasks reports whether a session waits for work it delegated: its own
// isn't over, though its turn is.
func (a *App) hasOpenTasks(sessionID string) bool {
	if a.store == nil {
		return false
	}
	for _, s := range a.store.Get().Sessions {
		if d := s.Delegated; d != nil && d.By == sessionID && d.Status == delegation.Working && !s.Archived {
			return true
		}
	}
	return false
}

// ── Telling whoever delegated it ──

// endTask records how a task ended and tells the session that gave it. body is
// for that agent; the user sees summary, or how the body opens.
func (a *App) endTask(meta config.SessionMeta, what, body, summary string) {
	if meta.Delegated == nil {
		return
	}
	if summary == "" {
		summary = mdtext.Preview(body, taskSummaryMax)
	}
	a.setTaskStatus(meta.ID, what, summary)
	a.tellDelegator(meta, what, body)
}

func (a *App) setTaskStatus(sessionID, status, summary string) {
	changed := a.updateSessionMeta(sessionID, func(s *config.SessionMeta) {
		if s.Delegated == nil {
			return
		}
		next := config.DelegatedTask{By: s.Delegated.By, Status: status, StartedAt: s.Delegated.StartedAt}
		if status == delegation.Working {
			next.StartedAt = time.Now().UnixMilli()
		} else {
			next.EndedAt, next.Summary = time.Now().UnixMilli(), summary
		}
		s.Delegated = &next
	})
	if changed {
		a.emit("sessions:changed")
	}
}

func (a *App) tellDelegator(task config.SessionMeta, what, body string) {
	by, ok := a.sessionMeta(task.Delegated.By)
	if !ok || by.Archived || a.shuttingDown {
		return
	}
	text := delegation.FormatReport(what, task.Name, task.ID, body)
	if a.chat == nil || !a.isChatView(by.ID) {
		_ = a.typePrompt(by.ID, text)
		return
	}
	a.loadChatHistory(by.ID)
	// Into the turn under way where there is one: what it is waiting to hear may
	// decide its next step.
	_, _ = a.chat.SubmitApp(by.ID, text, true)
}

// taskMaybeOver looks, in a moment, at whether a session's task is over.
func (a *App) taskMaybeOver(sessionID string) {
	if _, open := a.openTask(sessionID); !open {
		return
	}
	t := &a.tasks
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.timers == nil {
		t.timers = map[string]*time.Timer{}
	}
	if old := t.timers[sessionID]; old != nil {
		old.Stop()
	}
	t.timers[sessionID] = time.AfterFunc(t.settle(), func() {
		t.mu.Lock()
		delete(t.timers, sessionID)
		t.mu.Unlock()
		a.settleTask(sessionID)
	})
}

func (a *App) settleTask(sessionID string) {
	meta, open := a.openTask(sessionID)
	if !open || a.shuttingDown || isMoving(sessionID) {
		return
	}
	// Not over yet: more to say to it, something it left running that brings it
	// back, or work of its own it is waiting for.
	if s := a.activity.State(sessionID); s.Busy() || s.Background() || a.chat.HasQueued(sessionID) || a.hasOpenTasks(sessionID) {
		return
	}
	// One a failure ended is reported by that.
	if meta.LimitResume != nil || a.chat.FailedLast(sessionID) {
		return
	}
	end := a.lastTurn(sessionID)
	switch {
	case a.chat.IsHeld(sessionID):
		a.endTask(meta, delegation.Stopped, "The user stopped it. Ask them before starting it again.", "The user stopped it.")
	case end.stopped:
		a.endTask(meta, delegation.Stopped, "It was stopped before it finished.", "")
	case strings.TrimSpace(end.reply) == "":
		a.endTask(meta, delegation.Done, "It finished without saying anything. Use read_session_output to see what it did.", "Finished.")
	default:
		a.endTask(meta, delegation.Done, end.reply, "")
	}
}

// taskFailed is the turn-failure hook: the session that gave the task deals with
// it, not the user.
func (a *App) taskFailed(sessionID string, f chat.Failure, waits bool) {
	meta, open := a.openTask(sessionID)
	if !open {
		return
	}
	agent := agentName(sessionAdapterID(meta.AdapterID, meta.AgentCLI))
	elsewhere := fmt.Sprintf("hand it to another agent with reassign_task (taskId %q, see list_agents), which keeps what was done so far", meta.ID)
	if waits {
		when := agentpick.Trouble{Kind: f.Kind, Until: time.UnixMilli(f.ResetsAt)}
		a.tellDelegator(meta, delegation.HeldUp, fmt.Sprintf("%s: %s. It carries on by itself then. If the work can't wait, %s.", agent, when, elsewhere))
		return
	}
	var why, inShort string
	switch f.Kind {
	case chat.FailureLimit:
		why = fmt.Sprintf("%s reached its usage limit, and doesn't say when it resets. To go on, %s.", agent, elsewhere)
		inShort = agent + " reached its usage limit."
	case chat.FailureSignIn:
		why = fmt.Sprintf("%s isn't signed in, which only the user can fix. Tell them, or %s.", agent, elsewhere)
		inShort = agent + " isn't signed in."
	case chat.FailureNotInstalled:
		why = fmt.Sprintf("%s isn't installed on this machine. To go on, %s.", agent, elsewhere)
		inShort = agent + " isn't installed."
	default:
		why = fmt.Sprintf("It stopped on an error:\n\n%s\n\nSend it a prompt (send_prompt) to try again, or %s.", f.Text, elsewhere)
		inShort = mdtext.Preview(f.Text, taskSummaryMax)
	}
	a.endTask(meta, delegation.Failed, why, inShort)
}

// taskClosed: a task's session is closing under it. Whoever gave it is told a
// moment later, unless it was closed along with them.
func (a *App) taskClosed(sessionID string) {
	meta, open := a.openTask(sessionID)
	if !open || a.shuttingDown || isMoving(sessionID) {
		return
	}
	a.setTaskStatus(sessionID, delegation.Stopped, "Its session was closed.")
	time.AfterFunc(a.tasks.settle(), func() {
		a.tellDelegator(meta, delegation.Stopped, "Its session was closed before it finished.")
	})
}

// ── Steering one ──

// resumeTask: whoever delegated it has more to say to it, so it is at work for
// them again.
func (a *App) resumeTask(meta config.SessionMeta) {
	if meta.Delegated != nil && meta.Delegated.Status != delegation.Working {
		a.setTaskStatus(meta.ID, delegation.Working, "")
	}
}

// stopTask: they stopped it themselves, so there is nothing to tell them.
func (a *App) stopTask(meta config.SessionMeta) {
	if meta.Delegated != nil && meta.Delegated.Status == delegation.Working {
		a.setTaskStatus(meta.ID, delegation.Stopped, "")
	}
}

// reassignAgent puts another agent on a session's work, conversation and all:
// for one whose agent ran out of its plan, or isn't signed in. It keeps the
// permission mode it has. then is what the new agent is told; empty has it carry
// on. The error is for the agent that asked.
func (a *App) reassignAgent(meta config.SessionMeta, pick agentpick.Pick, then string) error {
	if problem := a.agentProblem(pick.AdapterID); problem != "" {
		return fmt.Errorf("%s can't take it either: %s.", agentName(pick.AdapterID), problem)
	}
	if !a.isChatView(meta.ID) {
		return fmt.Errorf("Only a session in the chat view can be given another agent.")
	}
	waiting, err := a.swapAgent(meta, pick)
	if err != nil {
		return err
	}
	if then = strings.TrimSpace(then); then == "" {
		then = "You are taking this work over from the agent above, which had to stop. Check what state the files are in, then carry on and finish it."
	}
	return a.submitPrompt(meta.ID, strings.Join(append([]string{then}, waiting...), "\n\n"))
}

// swapAgent is the move itself. It returns what was sent while the old agent
// couldn't work.
func (a *App) swapAgent(meta config.SessionMeta, pick agentpick.Pick) ([]string, error) {
	if err := a.exceedsMode(pick.AdapterID, a.modeOf(meta.ID)); err != nil {
		return nil, err
	}
	// The turn it is on ends without being the end of the work.
	if _, busy := pendingMoves.LoadOrStore(meta.ID, struct{}{}); busy {
		return nil, fmt.Errorf("That session is being moved. Try again in a moment.")
	}
	defer pendingMoves.Delete(meta.ID)
	// What was sent while it couldn't work goes to the new one, after this.
	waiting := a.chat.TakeQueue(meta.ID)
	if a.activity.State(meta.ID).Busy() {
		_ = a.interruptAgent(meta.ID)
		ctx, cancel := context.WithTimeout(context.Background(), reassignStopWait)
		a.activity.Wait(ctx, meta.ID, func(s activity.State) bool { return !s.Busy() })
		cancel()
	}
	pick = a.withUsual(pick)
	if pick.AdapterID == sessionAdapterID(meta.AdapterID, meta.AgentCLI) {
		a.dropNext(meta.ID)
		a.applyChatChoices(meta.ID, pick.Model, pick.Effort, "")
	} else if _, err := a.moveChatToAgent(meta.ID, agentMove{adapterID: pick.AdapterID, model: pick.Model, effort: pick.Effort, owned: true}); err != nil {
		return nil, err
	}
	return waiting, nil
}

// ── Lifecycle ──

// startDelegation settles the tasks the last run left open: their agents went
// with it. One waiting for a usage limit carries on by itself.
func (a *App) startDelegation() {
	a.onTurnFailure(a.taskFailed)
	now := time.Now().UnixMilli()
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			s := &cfg.Sessions[i]
			if s.Delegated == nil || s.Delegated.Status != delegation.Working || s.LimitResume != nil {
				continue
			}
			task := *s.Delegated
			task.Status, task.EndedAt, task.Summary = delegation.Stopped, now, "Cut off when the app closed."
			s.Delegated = &task
		}
	})
}
