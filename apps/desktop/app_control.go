package main

import (
	"fmt"
	"slices"
	"strings"

	"qterm/internal/activity"
	"qterm/internal/agentcli"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/managed"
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
		out = append(out, control.ProjectView{ProjectID: p.ID, Name: p.Name, Path: p.Path, IsCallerProject: p.ID == own})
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
	if err := h.ensureCallerMayDrive(callerSessionID, sessionID); err != nil {
		return err
	}
	return h.app.submitPrompt(sessionID, prompt)
}

func (h *controlHost) InterruptSession(callerSessionID, sessionID string) error {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == callerSessionID {
		return control.Fail("You cannot interrupt yourself.")
	}
	if err := h.ensureCallerMayDrive(callerSessionID, sessionID); err != nil {
		return err
	}
	return h.app.interruptAgent(sessionID)
}

func (h *controlHost) CloseSession(callerSessionID, sessionID string) error {
	sessionID = strings.TrimSpace(sessionID)
	if err := h.ensureCallerMayDrive(callerSessionID, sessionID); err != nil {
		return err
	}
	if sessionID == callerSessionID {
		return control.Fail("You cannot close yourself. Just finish your turn.")
	}
	cfg := h.app.store.Get()
	meta, _ := sessionByID(cfg, sessionID)
	if managed.IsBotSession(harnessStateOf(cfg), sessionID) {
		return control.Fail(fmt.Sprintf("%q is a bot. Only the user can remove one.", meta.Name))
	}
	// One the user started is theirs to close.
	if meta.ParentSessionID != callerSessionID && meta.CreatedBy != createdByAgent {
		mgr := managed.Of(harnessStateOf(cfg), sessionID)
		if mgr == nil || mgr.OwnerSessionID != callerSessionID {
			return control.Fail("You can only close sessions an agent started.")
		}
	}
	doomed := append(subSessionsOf(cfg, sessionID), sessionID)
	if slices.Contains(doomed, callerSessionID) {
		return control.Fail("You cannot close a session you are running under.")
	}
	for _, id := range doomed {
		_ = h.app.killSessionUnchecked(id)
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
	if err := h.ensureCallerMayDrive(callerSessionID, sessionID); err != nil {
		return err
	}
	if managed.IsBotSession(harnessStateOf(h.app.store.Get()), sessionID) {
		return control.Fail("A bot is renamed by editing the bot.")
	}
	if looksLikeAgentStatusTitle(name) {
		return control.Fail(fmt.Sprintf("%q says what an agent is doing, not what the session is about.", name))
	}
	if !h.app.renameSession(sessionID, name, renameAgent) {
		return control.Fail("Session not found.")
	}
	return nil
}

// NotifyUser puts something in front of the user, unless it isn't theirs to
// hear or they are already looking.
func (h *controlHost) NotifyUser(callerSessionID, title, body string, focus bool) (control.Delivery, error) {
	c := h.caller(callerSessionID)
	if c.Role == control.RoleMember && h.app.teamRunning(c.TeamID) {
		return control.Delivery{OK: true, Reason: "You are on a team, so the user is not watching you directly. Tell your lead with team_report, or call team_request_gate if you cannot continue without a person."}, nil
	}
	if strings.TrimSpace(title) == "" {
		title = h.app.sessionNotifyName(callerSessionID)
	}
	if strings.TrimSpace(body) == "" {
		body = "An agent needs you in Qterm."
	}
	h.app.noteAttention(callerSessionID, title, body)
	if focus {
		h.app.revealWindow()
		h.app.emit("app:focus-session", callerSessionID)
	}
	if h.app.appIsFront() && h.app.focusedSessionID == callerSessionID {
		return control.Delivery{OK: true, Reason: "the user is already looking at this session"}, nil
	}
	h.app.announce(announcement{
		tag: "control-" + callerSessionID, kind: notch.KindInput,
		title: title, body: body, sessionID: callerSessionID, reply: true,
	})
	return control.Delivery{OK: true, Delivered: true}, nil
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

func (h *controlHost) ensureCallerMayDrive(caller, target string) error {
	if target == "" {
		return control.Fail("Need a session id.")
	}
	if h.app.store == nil {
		return control.Fail("Control plane is not ready.")
	}
	return mayDrive(h.app.store.Get(), h.caller(caller), target)
}
