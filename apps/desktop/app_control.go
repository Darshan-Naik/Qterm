package main

import (
	"fmt"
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

type controlHost struct{ app *App }

func (h *controlHost) ListProjects() []map[string]any {
	list := h.app.ListProjects()
	out := make([]map[string]any, 0, len(list))
	for _, p := range list {
		out = append(out, map[string]any{"id": p.ID, "name": p.Name, "path": p.Path})
	}
	return out
}

func (h *controlHost) ListSessions(callerSessionID string) []control.SessionView {
	_ = callerSessionID
	live := h.app.ListSessions()
	out := make([]control.SessionView, 0, len(live))
	for _, s := range live {
		out = append(out, h.viewOf(s))
	}
	return out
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
		ParentSessionID: s.ParentSessionID,
		CreatedBy:       s.CreatedBy,
		Status:          h.SessionStatus(s.ID),
	}
}

func (h *controlHost) SpawnSession(callerSessionID string, args map[string]any) (control.SessionView, error) {
	projectID, _ := args["projectId"].(string)
	name, _ := args["name"].(string)
	adapterID, _ := args["adapterId"].(string)
	view, _ := args["view"].(string)
	prompt, _ := args["prompt"].(string)
	cwd, _ := args["cwd"].(string)

	callerMeta, _ := h.app.sessionMeta(callerSessionID)
	if projectID == "" {
		projectID = callerMeta.ProjectID
		if cwd == "" {
			cwd = callerMeta.Cwd
		}
	} else if projectID != project.HomeID {
		if _, ok := h.app.projects.Get(projectID); !ok {
			return control.SessionView{}, control.Fail(fmt.Sprintf("No project %q. Use list_projects to see what there is.", projectID))
		}
	}
	adapterID, err := h.spawnAdapterID(adapterID, callerMeta)
	if err != nil {
		return control.SessionView{}, err
	}
	if strings.TrimSpace(view) == "" {
		view = h.app.defaultSessionView()
	}
	view = sessionlaunch.NormalizeView(view)

	// Cap agent-created sessions in this project.
	n := 0
	for _, s := range h.app.store.Get().Sessions {
		if s.ProjectID == projectID && s.CreatedBy == "agent" {
			n++
		}
	}
	if n >= control.MaxAgentSessions() {
		return control.SessionView{}, control.Fail("Too many agent sessions in this project. Close some before starting another.")
	}

	dto, err := h.app.createAgentSession(sessionlaunch.Spec{
		ProjectID: projectID,
		Name:      name,
		Cwd:       cwd,
		AdapterID: adapterID,
		View:      view,
		ParentID:  callerSessionID,
		CreatedBy: "agent",
	})
	if err != nil {
		return control.SessionView{}, err
	}
	// A bot follows what it starts, so it hears when the session finishes a turn.
	if c := h.caller(callerSessionID); c.Role == control.RoleBot {
		_ = h.app.AddBotFollowedSession(c.BotID, dto.ID)
	}

	if strings.TrimSpace(prompt) != "" {
		go func(sid, p string) {
			_ = h.app.submitPromptWhenUp(sid, p)
		}(dto.ID, prompt)
	}
	return h.viewOf(dto), nil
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
	if err := h.ensureCallerMayDrive(callerSessionID, sessionID); err != nil {
		return err
	}
	return h.app.submitPrompt(sessionID, prompt)
}

func (h *controlHost) InterruptSession(callerSessionID, sessionID string) error {
	sessionID = strings.TrimSpace(sessionID)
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
	// Following a session lets a bot steer it, not end it: only a session the
	// caller started (or manages) may be closed.
	if sessionID == callerSessionID {
		return control.Fail("You cannot close yourself. Just finish your turn.")
	}
	meta, ok := h.app.sessionMeta(sessionID)
	if ok && meta.ParentSessionID != callerSessionID {
		mgr := managed.Of(h.app.harnessState(), sessionID)
		if mgr == nil || mgr.OwnerSessionID != callerSessionID {
			return control.Fail("You can only close sessions you started.")
		}
	}
	return h.app.killSessionUnchecked(sessionID)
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
	if !h.app.renameSession(sessionID, name, renameAgent) {
		return control.Fail("Session not found.")
	}
	return nil
}

func (h *controlHost) NotifyUser(callerSessionID, title, body string, focus bool) error {
	if strings.TrimSpace(title) == "" {
		title = h.app.sessionNotifyName(callerSessionID)
	}
	if strings.TrimSpace(body) == "" {
		body = "An agent needs you in Qterm."
	}
	h.app.noteAttention(callerSessionID, title, body)
	h.app.announce(announcement{
		tag: "control-" + callerSessionID, kind: notch.KindInput,
		title: title, body: body, sessionID: callerSessionID, reply: true,
	})
	if focus {
		h.app.revealWindow()
		if h.app.app != nil {
			h.app.emit("app:focus-session", callerSessionID)
		}
	}
	return nil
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
