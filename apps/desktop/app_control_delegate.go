package main

import (
	"fmt"
	"strings"

	"github.com/google/uuid"

	"qterm/internal/agentpick"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/mdtext"
	"qterm/internal/orchestrators"
)

// Handing work to another agent. The deciding is in app_delegation.go and
// app_agent_choice.go; these check what the caller may ask for.

// taskTitleMax is how much of a task names it when nothing else does.
const taskTitleMax = 60

func (h *controlHost) ListAgents(caller string, _ map[string]any) (any, error) {
	fits := h.app.canWorkUnattended
	if h.caller(caller).OnOrchestrator() {
		fits = h.app.canJoinTeam
	}
	h.app.usage().FreshenLimits()
	agents := h.app.workAgents(fits)
	for i := range agents {
		agents[i].Usage = h.app.usageLeft(agents[i].ID)
	}
	return agentpick.Options(agents, h.app.health()), nil
}

// pickFrom is the agent, model and effort a call names, checked.
func (h *controlHost) pickFrom(args map[string]any, fallback agentpick.Pick) (agentpick.Pick, error) {
	pick, err := agentpick.Resolve(askedAgent(args), fallback, h.app.workAgents(h.app.canWorkUnattended))
	if err != nil {
		return agentpick.Pick{}, control.Fail(err.Error())
	}
	return pick, nil
}

func (h *controlHost) DelegateTask(caller string, args map[string]any) (any, error) {
	task := argString(args, "task")
	if task == "" {
		return nil, control.Fail("Need a task: it is all the agent will know.")
	}
	from, ok := h.app.sessionMeta(caller)
	if !ok {
		return nil, control.Fail("Control plane is not ready.")
	}
	place, err := h.spawnPlace(from, map[string]any{"projectId": args["projectId"]})
	if err != nil {
		return nil, err
	}
	if err := h.refuseIfCrowded(place.projectID); err != nil {
		return nil, err
	}
	pick, err := h.pickFrom(args, h.app.pickOf(from))
	if err != nil {
		return nil, err
	}
	if err := h.app.taskRefusal(from, pick.AdapterID); err != nil {
		return nil, control.Fail(err.Error())
	}
	branch := argString(args, "branch")
	if branch != "" {
		if place, err = h.app.checkoutOf(caller, place.projectID, branch); err != nil {
			return nil, err
		}
	}
	title := argString(args, "title")
	if title == "" {
		title = mdtext.Preview(task, taskTitleMax)
	}
	dto, err := h.app.delegateTask(taskInput{From: from, Task: task, Title: title, Pick: pick, Place: place})
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	out := map[string]any{
		"ok": true, "taskId": dto.ID, "title": dto.Name, "link": sessionLink(dto.ID, dto.Name), "agent": pick.AdapterID,
		"note": "Its result will arrive here as a message. Do not poll for it.",
	}
	if pick.Model != "" {
		out["model"] = pick.Model
	}
	if branch != "" {
		out["branch"], out["cwd"] = branch, dto.Cwd
	}
	return out, nil
}

func (h *controlHost) ReassignTask(caller string, args map[string]any) (any, error) {
	meta, ok := h.app.sessionMeta(argString(args, "taskId"))
	if !ok || !delegatedBy(meta, caller) {
		return nil, control.Fail("That is not a task you delegated.")
	}
	if argString(args, "agent") == "" {
		return nil, control.Fail("Name the agent to put on it, from list_agents.")
	}
	pick, err := h.pickFrom(args, agentpick.Pick{})
	if err != nil {
		return nil, err
	}
	// Before it is prompted: how its turn ends is looked at while it is open.
	h.app.resumeTask(meta)
	if err := h.app.reassignAgent(meta, pick, argString(args, "prompt")); err != nil {
		h.app.updateSessionMeta(meta.ID, func(s *config.SessionMeta) { s.Delegated = meta.Delegated })
		h.app.emit("sessions:changed")
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "taskId": meta.ID, "agent": pick.AdapterID}, nil
}

// BecomeOrchestrator turns the caller into the lead of a team of its own.
func (h *controlHost) BecomeOrchestrator(caller string, args map[string]any) (any, error) {
	title, brief := argString(args, "title"), argString(args, "brief")
	if title == "" || brief == "" {
		return nil, control.Fail("Need a title and a brief: your team can't see this conversation.")
	}
	meta, ok := h.app.sessionMeta(caller)
	if !ok {
		return nil, control.Fail("Control plane is not ready.")
	}
	if err := h.app.promotionRefusal(meta); err != nil {
		return nil, control.Fail(err.Error())
	}
	// A team acts without asking. A session that has to ask before each step can't
	// give itself that; the user can.
	if !agentpick.ActsAlone(h.app.modeOf(caller)) {
		resp, err := h.app.askInChat(caller, chat.Approval{
			ID: "become-orchestrator:" + uuid.NewString()[:8], ToolName: "become_orchestrator",
			Title:  "Turn this session into an orchestrator: " + title,
			Reason: "It will hire a team that works without asking at each step.",
			Input:  map[string]any{"brief": brief},
		}, nil)
		if err != nil || resp.Decision != "allow" {
			return nil, control.Fail("The user said no. Carry on in this session, or ask them how they want it done.")
		}
	}
	approval := orchestrators.ApprovalAutonomous
	if gated, _ := args["gated"].(bool); gated {
		approval = orchestrators.ApprovalGated
	}
	o, err := h.app.promoteToOrchestrator(promoteInput{SessionID: caller, Title: title, Brief: brief, Approval: approval})
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{
		"ok": true, "orchestratorId": o.ID, "orchestrator": o.Title,
		"note": "End your turn now. You will be started again as the lead and prompted to hire your team.",
	}, nil
}

func delegatedBy(meta config.SessionMeta, sessionID string) bool {
	return meta.Delegated != nil && meta.Delegated.By == strings.TrimSpace(sessionID)
}

// refuseIfCrowded: starting sessions needs no approval, so the only thing
// between a confused loop and a hundred running agents is this.
func (h *controlHost) refuseIfCrowded(projectID string) error {
	n := agentSessionsIn(h.app.store.Get(), projectID)
	if n < control.MaxAgentSessions() {
		return nil
	}
	return control.Fail(fmt.Sprintf("%d agent-started sessions are already running there, which is the limit. Close some with close_session before starting more.", n))
}
