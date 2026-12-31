package main

import (
	"fmt"
	"slices"
	"strings"

	"qterm/internal/activity"
	"qterm/internal/agentcli"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/notch"
	"qterm/internal/project"
	"qterm/internal/sessionlaunch"
)

// createdByAgent marks a session an agent opened, not the user.
const createdByAgent = "agent"

type controlHost struct{ app *App }

func (h *controlHost) ListProjects(caller string) []control.ProjectView {
	own := h.caller(caller).ProjectID
	list := h.app.ListProjects()
	out := make([]control.ProjectView, 0, len(list))
	for _, p := range list {
		out = append(out, control.ProjectView{ID: p.ID, Name: p.Name, Path: p.Path, Color: p.Color, IsCallerProject: p.ID == own})
	}
	return out
}

// knownProject refuses a project id nothing in the app has. None given is fine.
func (h *controlHost) knownProject(id string) error {
	if id == "" || id == project.HomeID {
		return nil
	}
	if _, ok := h.projectMeta(id); !ok {
		return control.Fail(fmt.Sprintf("No project %q. Use list_projects to see what there is.", id))
	}
	return nil
}

// ListSessions lists the sessions with an agent in them. Shells are
// list_terminals' to show.
func (h *controlHost) ListSessions(caller, projectID string) ([]control.SessionView, error) {
	if err := h.knownProject(projectID); err != nil {
		return nil, err
	}
	live := h.app.ListSessions()
	out := make([]control.SessionView, 0, len(live))
	for _, s := range live {
		if s.Kind != sessionlaunch.KindAgent && s.AgentCLI == "" {
			continue
		}
		if projectID != "" && normProjectID(s.ProjectID) != normProjectID(projectID) {
			continue
		}
		view := h.viewOf(s)
		view.IsCaller = s.ID == caller
		out = append(out, view)
	}
	return out, nil
}

func (h *controlHost) viewOf(s SessionDTO) control.SessionView {
	projectName := ""
	if s.ProjectID != "" && s.ProjectID != project.HomeID {
		if p, ok := h.app.projects.Get(s.ProjectID); ok {
			projectName = p.Name
		}
	}
	return control.SessionView{
		SessionID:       s.ID,
		Name:            s.Name,
		ProjectID:       s.ProjectID,
		ProjectName:     projectName,
		Cwd:             s.Cwd,
		AdapterID:       s.AdapterID,
		Link:            sessionLink(s.ID, s.Name),
		ParentSessionID: s.ParentSessionID,
		CreatedBy:       s.CreatedBy,
		Status:          h.SessionStatus(s.ID),
	}
}

// spawnAdapterID picks the agent for spawn_session: the one asked for, else
// the caller's own, else the app's default agent.
func (h *controlHost) spawnAdapterID(requested string, caller config.SessionMeta) (string, error) {
	requested = strings.TrimSpace(requested)
	if requested != "" {
		if _, ok := agentcli.Find(requested); !ok {
			return "", control.Fail(fmt.Sprintf("No agent %q.", requested))
		}
		return requested, nil
	}
	for _, id := range []string{caller.AdapterID, caller.AgentCLI, h.app.defaultAdapterID()} {
		id = strings.TrimSpace(id)
		if id == "" {
			continue
		}
		if _, ok := agentcli.Find(id); ok {
			return id, nil
		}
	}
	return "", control.Fail("No default agent is set. Pass adapterId.")
}

func (h *controlHost) SendPrompt(callerSessionID, sessionID, prompt string) error {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return control.Fail("Need a session id.")
	}
	if sessionID == callerSessionID {
		return control.Fail("You cannot send a prompt to yourself.")
	}
	if strings.TrimSpace(prompt) == "" {
		return control.Fail("Need a prompt.")
	}
	if err := h.needSession(sessionID); err != nil {
		return err
	}
	if err := h.stillOnTeam(sessionID); err != nil {
		return err
	}
	if meta, ok := h.app.sessionMeta(sessionID); ok && delegatedBy(meta, callerSessionID) {
		h.app.resumeTask(meta)
	}
	return toolErr(h.app.submitPrompt(sessionID, prompt))
}

// stillOnTeam refuses a member that was released: its conversation is kept to
// be read, and a message would start its agent again.
func (h *controlHost) stillOnTeam(sessionID string) error {
	if _, seat, ok := h.app.orchestratorSeat(sessionID); ok && seat.State == "dismissed" {
		return control.Fail(fmt.Sprintf("%s has been released, so its session can only be read.", memberLabel(seat)))
	}
	return nil
}

func (h *controlHost) InterruptSession(callerSessionID, sessionID string) error {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == callerSessionID {
		return control.Fail("You cannot interrupt yourself.")
	}
	if err := h.needSession(sessionID); err != nil {
		return err
	}
	h.stopOwnTask(callerSessionID, sessionID)
	return toolErr(h.app.interruptAgent(sessionID))
}

// stopOwnTask: an agent ending a task it gave isn't told that it ended.
func (h *controlHost) stopOwnTask(callerSessionID, sessionID string) {
	if meta, ok := h.app.sessionMeta(sessionID); ok && delegatedBy(meta, callerSessionID) {
		h.app.stopTask(meta)
	}
}

func (h *controlHost) CloseSession(callerSessionID, sessionID string) error {
	sessionID = strings.TrimSpace(sessionID)
	if err := h.needSession(sessionID); err != nil {
		return err
	}
	if sessionID == callerSessionID {
		return control.Fail("You cannot close yourself. Just finish your turn.")
	}
	if slices.Contains(subSessionsOf(h.app.store.Get(), sessionID), callerSessionID) {
		return control.Fail("You cannot close a session you are running under.")
	}
	h.stopOwnTask(callerSessionID, sessionID)
	return toolErr(h.app.closeForAgent(sessionID))
}

// closeForAgent closes a session at an agent's request, whoever it belongs to.
// One that a bot or an orchestrator is built on isn't pulled from under it: a
// bot's agent stops, a team member is released, and an orchestrator is
// cancelled, each keeping its conversation.
func (a *App) closeForAgent(sessionID string) error {
	if _, ok := a.botForOwnSession(sessionID); ok {
		_ = a.interruptAgent(sessionID)
		a.closeACP(sessionID)
		return nil
	}
	if o, seat, ok := a.orchestratorSeat(sessionID); ok {
		if isLeadSeat(seat) {
			return a.cancelOrchestrator(o.ID, "Closed by an agent.")
		}
		return a.releaseOrchestratorMember(o.ID, sessionID, "", "Closed by an agent.")
	}
	for _, id := range append(subSessionsOf(a.store.Get(), sessionID), sessionID) {
		_ = a.killSessionUnchecked(id)
	}
	return nil
}

// subSessionsOf is every session under one, deepest first: closed in that order
// nothing is left pointing at a parent already gone.
func subSessionsOf(cfg config.AppConfig, id string) []string {
	var out []string
	seen := map[string]bool{id: true}
	var walk func(parent string)
	walk = func(parent string) {
		for _, s := range cfg.Sessions {
			if s.ParentSessionID != parent || seen[s.ID] || s.Archived {
				continue
			}
			seen[s.ID] = true
			walk(s.ID)
			out = append(out, s.ID)
		}
	}
	walk(id)
	return out
}

func (h *controlHost) RenameSession(callerSessionID, sessionID, name string) error {
	sessionID = strings.TrimSpace(sessionID)
	name = strings.TrimSpace(name)
	if name == "" {
		return control.Fail("Need a name.")
	}
	if err := h.needSession(sessionID); err != nil {
		return err
	}
	if looksLikeAgentStatusTitle(name) {
		return control.Fail(fmt.Sprintf("%q says what an agent is doing, not what the session is about.", name))
	}
	if !h.app.renameSession(sessionID, name, renameAgent) {
		return control.Fail("Session not found.")
	}
	// A bot and its conversation go by one name.
	if bot, ok := h.app.botForOwnSession(sessionID); ok {
		if _, err := h.app.updateBotMeta(bot.ID, func(b *config.BotMeta) { b.Name = name }); err != nil {
			return control.Fail(err.Error())
		}
		h.app.emit("bots:changed")
	}
	return nil
}

// NotifyUser puts something in front of the user, unless they are already
// looking.
func (h *controlHost) NotifyUser(callerSessionID, title, body string, focus bool) (control.Delivery, error) {
	if strings.TrimSpace(title) == "" {
		title = h.app.sessionNotifyName(callerSessionID)
	}
	if strings.TrimSpace(body) == "" {
		body = "An agent needs you in Qterm."
	}
	// A hired team member or bot worker answers to its lead or bot, not the user.
	if _, kept := h.app.owners().Keeper(callerSessionID); kept {
		return control.Delivery{
			OK:     true,
			Reason: "You are working for a bot, so the user is not watching you directly. Report to your bot in your reply.",
		}, nil
	}
	if h.app.notifyRuleFor(callerSessionID) == notifyNothing {
		return control.Delivery{
			OK:     true,
			Reason: "You are on an orchestrator team, so the user is not watching you directly. Tell your lead with team_report, or call team_request_gate if you genuinely cannot continue without a human.",
		}, nil
	}
	// A bot's reply is announced as its turn ends: with this line, once, rather
	// than here and then again.
	if h.app.owners().IsBotSession(callerSessionID) && h.app.noteBotAlert(callerSessionID, body) {
		return control.Delivery{OK: true, Reason: "it is said with your reply, when this turn ends"}, nil
	}
	h.app.noteAttention(callerSessionID, title, body)
	if focus {
		h.app.revealWindow()
		h.app.emit("app:focus-session", callerSessionID)
	}
	if h.app.appIsFront() {
		reason := "the user is already in the app"
		if h.app.focusedSession() == callerSessionID {
			reason = "the user is already looking at this session"
		}
		return control.Delivery{OK: true, Reason: reason}, nil
	}
	delivered := h.app.announce(announcement{
		tag: "control-" + callerSessionID, kind: notch.KindInput,
		title: title, body: body, sessionID: callerSessionID, reply: true,
	})
	return control.Delivery{OK: true, Delivered: delivered}, nil
}

func (h *controlHost) ReadHandoff(callerSessionID, handoffID string) (string, error) {
	if h.app.handoffs == nil {
		return "", control.Fail("No hand-offs available.")
	}
	return h.app.handoffs.Read(callerSessionID, handoffID)
}

func (h *controlHost) SessionStatus(sessionID string) control.SessionStatus {
	return controlStatus(h.app.activity.State(sessionID))
}

// controlStatus is a session's activity as the control tools report it.
func controlStatus(s activity.State) control.SessionStatus {
	return control.SessionStatus{
		Alive: s.Alive, Working: s.Working, AwaitingInput: s.Blocked, Failed: s.Failed,
		Tool: s.Tool, Subagents: s.Agents, BackgroundCommands: s.Commands,
		Compacting: s.Compacting, LastEventAt: s.LastEventAt,
	}
}

// needSession checks that a session exists: an agent may prompt, interrupt,
// rename or close any.
func (h *controlHost) needSession(target string) error {
	if target == "" {
		return control.Fail("Need a session id.")
	}
	if h.app.store == nil {
		return control.Fail("Control plane is not ready.")
	}
	if _, ok := sessionByID(h.app.store.Get(), target); !ok {
		return control.Fail(fmt.Sprintf("No session %q. Use list_sessions to see what there is.", target))
	}
	return nil
}
