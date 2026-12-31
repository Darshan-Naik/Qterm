package main

import (
	"fmt"
	"strings"

	"qterm/internal/agentpick"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/managed"
	"qterm/internal/orchestrators"
)

// toolErr passes the app's own refusal through as written: the agent reading it
// is told why, where a bare error would only say that something went wrong.
func toolErr(err error) error {
	if err == nil {
		return nil
	}
	return control.Fail(err.Error())
}

func (h *controlHost) callerOrchestratorAndSeat(caller, requestedOrchestratorID string) (OrchestratorDTO, config.OrchestratorMemberMeta, error) {
	requestedOrchestratorID = strings.TrimSpace(requestedOrchestratorID)
	list := h.app.ListOrchestrators()
	for _, t := range list {
		if requestedOrchestratorID != "" && t.ID != requestedOrchestratorID {
			continue
		}
		for _, m := range t.Members {
			if m.SessionID == caller {
				return t, m, nil
			}
		}
		if t.LeadSessionID == caller {
			return t, config.OrchestratorMemberMeta{
				OrchestratorID: t.ID, SessionID: caller, Role: managed.LeadRoleName,
				Name: t.Title + " · lead", State: "active",
			}, nil
		}
	}
	return OrchestratorDTO{}, config.OrchestratorMemberMeta{}, control.Fail("You are not part of a team, so team tools do not apply to this session.")
}

func findOrchestratorMember(t OrchestratorDTO, memberID string) (config.OrchestratorMemberMeta, bool) {
	memberID = strings.TrimSpace(memberID)
	for _, m := range t.Members {
		if m.SessionID == memberID {
			return m, true
		}
	}
	return config.OrchestratorMemberMeta{}, false
}

func (h *controlHost) TeamRoster(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerOrchestratorAndSeat(caller, argString(args, "orchestratorId"))
	if err != nil {
		return nil, err
	}
	members := make([]map[string]any, 0, len(t.Members))
	for _, m := range t.Members {
		entry := map[string]any{
			"memberId":  m.SessionID,
			"sessionId": m.SessionID,
			"role":      m.Role,
			"roleId":    m.RoleID,
			"name":      m.Name,
			"charter":   m.Charter,
			"reportsTo": m.ReportsTo,
			"writes":    m.Writes,
			"adapterId": m.AdapterID,
			"state":     m.State,
			"readOnly":  m.Role != managed.LeadRoleName && m.State == "dismissed",
			"isYou":     m.SessionID == me.SessionID,
			"status":    h.SessionStatus(m.SessionID),
		}
		if missing := orchestrators.MissingSkills(m.SkillsRequired, m.SkillsSeen); len(missing) > 0 {
			entry["skillsStillRequired"] = missing
		}
		members = append(members, entry)
	}
	return map[string]any{
		"orchestratorId": t.ID,
		"title":          t.Title,
		"brief":          t.Brief,
		"plan":           t.Plan,
		"summary":        t.Summary,
		"projectId":      t.ProjectID,
		"leadSessionId":  t.LeadSessionID,
		"status":         t.Status,
		"approvalMode":   t.ApprovalMode,
		"maxMembers":     orchestrators.MaxMembers,
		"members":        members,
	}, nil
}

func (h *controlHost) TeamMessage(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerOrchestratorAndSeat(caller, argString(args, "orchestratorId"))
	if err != nil {
		return nil, err
	}
	if me.State == "dismissed" {
		return nil, control.Fail("You have been released from this team.")
	}
	to := argString(args, "to")
	body := argString(args, "body")
	if to == "" || body == "" {
		return nil, control.Fail("Need to and body.")
	}
	if to == me.SessionID {
		return nil, control.Fail("You cannot message yourself.")
	}
	target, ok := findOrchestratorMember(t, to)
	if !ok {
		return nil, control.Fail("That session is not on this team. Use team_roster to see who is.")
	}
	if target.State == "dismissed" {
		return nil, control.Fail(fmt.Sprintf("%s has already been released.", target.Name))
	}
	kind := strings.ToLower(argString(args, "kind"))
	switch kind {
	case "question", "answer", "handoff", "note":
	default:
		kind = "note"
	}
	framed := orchestrators.FormatOrchestratorMessage(kind, me.Role, me.Name, body, argStrings(args, "artifacts"))
	if err := h.app.submitPrompt(target.SessionID, framed); err != nil {
		return nil, control.Fail(err.Error())
	}
	h.app.logOrchestrator(t.ID, kind, &me, &target, body, argStrings(args, "artifacts"))
	return map[string]any{"ok": true, "orchestratorId": t.ID, "to": target.SessionID, "deliveredTo": target.Name, "kind": kind}, nil
}

func (h *controlHost) TeamReport(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerOrchestratorAndSeat(caller, argString(args, "orchestratorId"))
	if err != nil {
		return nil, err
	}
	if me.State == "dismissed" {
		return nil, control.Fail("You have been released from this team.")
	}
	body := argString(args, "body")
	if body == "" {
		return nil, control.Fail("Need a report body.")
	}
	kind := strings.ToLower(argString(args, "kind"))
	switch kind {
	case "progress", "result", "blocked":
	default:
		kind = "progress"
	}
	if me.Role != managed.LeadRoleName {
		if kind == "result" {
			_ = h.app.SetOrchestratorMemberState(t.ID, me.SessionID, "done")
		} else if kind == "blocked" {
			_ = h.app.SetOrchestratorMemberState(t.ID, me.SessionID, "blocked")
		}
	}
	recipientID := strings.TrimSpace(me.ReportsTo)
	if recipientID == "" {
		recipientID = t.LeadSessionID
	}
	reportedTo := "the user"
	reportedToID := ""
	if recipientID != "" && recipientID != me.SessionID {
		if target, ok := findOrchestratorMember(t, recipientID); ok && target.State != "dismissed" {
			framed := orchestrators.FormatOrchestratorMessage(kind, me.Role, me.Name, body, argStrings(args, "artifacts"))
			if err := h.app.submitPrompt(target.SessionID, framed); err != nil {
				return nil, control.Fail(err.Error())
			}
			reportedTo = target.Name
			reportedToID = target.SessionID
		}
	}
	var to *config.OrchestratorMemberMeta
	if target, ok := findOrchestratorMember(t, reportedToID); ok {
		to = &target
	}
	h.app.logOrchestrator(t.ID, kind, &me, to, body, argStrings(args, "artifacts"))
	out := map[string]any{
		"ok":             true,
		"orchestratorId": t.ID,
		"kind":           kind,
		"reportedTo":     reportedTo,
	}
	// Told on every report, so a member learns of the gap while it can act.
	if owed := orchestrators.MissingSkills(me.SkillsRequired, me.SkillsSeen); len(owed) > 0 {
		out["skillsStillRequired"] = owed
	}
	return out, nil
}

func (h *controlHost) TeamInterrupt(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerOrchestratorAndSeat(caller, argString(args, "orchestratorId"))
	if err != nil {
		return nil, err
	}
	if me.State == "dismissed" {
		return nil, control.Fail("You have been released from this team.")
	}
	memberID := argString(args, "memberId")
	if memberID == "" {
		memberID = argString(args, "sessionId")
	}
	if memberID == "" {
		return nil, control.Fail("Need memberId and reason.")
	}
	target, err := h.app.interruptOrchestratorMember(t.ID, memberID, me.SessionID, argString(args, "reason"))
	if err != nil {
		return nil, toolErr(err)
	}
	return map[string]any{"ok": true, "orchestratorId": t.ID, "interrupted": target.Name, "memberId": target.SessionID}, nil
}

func (h *controlHost) TeamDismiss(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerOrchestratorAndSeat(caller, argString(args, "orchestratorId"))
	if err != nil {
		return nil, err
	}
	if me.State == "dismissed" {
		return nil, control.Fail("You have been released from this team.")
	}
	memberID := argString(args, "memberId")
	if memberID == "" {
		memberID = argString(args, "sessionId")
	}
	if memberID == "" {
		return nil, control.Fail("Need memberId.")
	}
	if memberID == caller {
		return nil, control.Fail("You cannot dismiss yourself. Use team_finish.")
	}
	target, ok := findOrchestratorMember(t, memberID)
	if !ok {
		return nil, control.Fail("No such member on this team. Use team_roster to see who is.")
	}
	if target.Role == managed.LeadRoleName {
		return nil, control.Fail("The lead cannot be dismissed.")
	}
	// You release the people you hired; the lead releases anyone.
	if t.LeadSessionID != caller && target.ReportsTo != caller {
		return nil, control.Fail(fmt.Sprintf("%s does not report to you. Ask the lead to release them.", memberLabel(target)))
	}
	if err := h.app.releaseOrchestratorMember(t.ID, target.SessionID, caller, argString(args, "reason")); err != nil {
		return nil, toolErr(err)
	}
	return map[string]any{
		"ok":             true,
		"orchestratorId": t.ID,
		"dismissed":      target.Name,
		"memberId":       target.SessionID,
		"readOnly":       true,
	}, nil
}

func (h *controlHost) TeamUpdatePlan(caller string, args map[string]any) (any, error) {
	t, _, err := h.callerOrchestratorAndSeat(caller, argString(args, "orchestratorId"))
	if err != nil {
		return nil, err
	}
	if t.LeadSessionID != caller {
		return nil, control.Fail("Only the lead can update the plan or status.")
	}
	planRaw, hasPlan := args["plan"].(string)
	briefRaw, hasBrief := args["brief"].(string)
	statusRaw, hasStatus := args["status"].(string)
	if !hasPlan && !hasBrief && !hasStatus {
		return nil, control.Fail("Provide plan, brief, or status to update.")
	}
	nextStatus := strings.TrimSpace(statusRaw)
	if hasStatus && nextStatus != orchestrators.StatusActive && nextStatus != orchestrators.StatusPaused {
		return nil, control.Fail("Status must be active or paused. Use team_finish to close the orchestrator.")
	}
	var updated config.OrchestratorMeta
	found := false
	_ = h.app.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Orchestrators {
			if cfg.Orchestrators[i].ID != t.ID {
				continue
			}
			found = true
			if hasPlan {
				cfg.Orchestrators[i].Plan = strings.TrimSpace(planRaw)
			}
			if hasBrief {
				cfg.Orchestrators[i].Brief = strings.TrimSpace(briefRaw)
			}
			if hasStatus {
				cfg.Orchestrators[i].Status = nextStatus
			}
			updated = cfg.Orchestrators[i]
			return
		}
	})
	if !found {
		return nil, control.Fail("Orchestrator not found.")
	}
	if h.app.app != nil {
		h.app.emit("orchestrators:changed")
	}
	return map[string]any{
		"ok":             true,
		"orchestratorId": updated.ID,
		"status":         updated.Status,
		"plan":           updated.Plan,
		"brief":          updated.Brief,
	}, nil
}

func (h *controlHost) TeamRequestGate(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerOrchestratorAndSeat(caller, argString(args, "orchestratorId"))
	if err != nil {
		return nil, err
	}
	if me.State == "dismissed" {
		return nil, control.Fail("You have been released from this team.")
	}
	summary := argString(args, "summary")
	if summary == "" {
		return nil, control.Fail("Need a summary.")
	}
	// Held open until the user decides (or the gate times out, or the orchestrator
	// is paused, cancelled or finished out from under it).
	gate, ans, err := h.app.awaitOrchestratorGate(t.ID, caller, argString(args, "checkpoint"), summary)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	out := map[string]any{
		"ok": true, "gateId": gate.ID, "orchestratorId": gate.OrchestratorID,
		"checkpoint": gate.Checkpoint, "decision": ans.Decision,
	}
	if ans.Note != "" {
		out["note"] = ans.Note
	}
	return out, nil
}

func (h *controlHost) TeamFinish(caller string, args map[string]any) (any, error) {
	t, _, err := h.callerOrchestratorAndSeat(caller, argString(args, "orchestratorId"))
	if err != nil {
		return nil, err
	}
	if t.LeadSessionID != caller {
		return nil, control.Fail("Only the lead can finish an orchestrator.")
	}
	summary := argString(args, "summary")
	released, err := h.app.finishOrchestrator(t.ID, caller, summary)
	if err != nil {
		return nil, toolErr(err)
	}
	return map[string]any{
		"ok":             true,
		"orchestratorId": t.ID,
		"status":         orchestrators.StatusDone,
		"summary":        summary,
		"dismissed":      released,
	}, nil
}

func (h *controlHost) TeamHire(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerOrchestratorAndSeat(caller, argString(args, "orchestratorId"))
	if err != nil {
		return nil, err
	}
	if me.State == "dismissed" {
		return nil, control.Fail("You have been released from this team.")
	}
	role := argString(args, "role")
	title := argString(args, "title")
	charter := argString(args, "charter")
	if role == "" || title == "" || charter == "" {
		return nil, control.Fail("Need role, title, and charter.")
	}
	member, err := h.app.hireOrchestratorMember(teamHireInput{
		OrchestratorID: t.ID, BySession: caller, Role: role, Title: title, Charter: charter,
		ReportsTo: argString(args, "reportsTo"), Agent: askedAgent(args),
	})
	if err != nil {
		return nil, toolErr(err)
	}
	return map[string]any{
		"ok":             true,
		"memberId":       member.SessionID,
		"sessionId":      member.SessionID,
		"role":           member.Role,
		"roleId":         member.RoleID,
		"writes":         member.Writes,
		"title":          member.Name,
		"reportsTo":      member.ReportsTo,
		"agent":          member.AdapterID,
		"orchestratorId": t.ID,
	}, nil
}

// askedAgent is the agent, model and effort a call names, unchecked. adapterId
// is what the agent was called here before.
func askedAgent(args map[string]any) agentpick.Pick {
	asked := agentpick.Pick{AdapterID: argString(args, "agent"), Model: argString(args, "model"), Effort: argString(args, "effort")}
	if asked.AdapterID == "" {
		asked.AdapterID = argString(args, "adapterId")
	}
	return asked
}

// TeamReassign puts another agent on a member's work.
func (h *controlHost) TeamReassign(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerOrchestratorAndSeat(caller, argString(args, "orchestratorId"))
	if err != nil {
		return nil, err
	}
	if me.State == "dismissed" {
		return nil, control.Fail("You have been released from this team.")
	}
	target, ok := findOrchestratorMember(t, argString(args, "memberId"))
	switch {
	case !ok:
		return nil, control.Fail("No such member on this team. Use team_roster to see who is.")
	case target.SessionID == caller:
		return nil, control.Fail("You cannot reassign yourself.")
	case target.State == "dismissed":
		return nil, control.Fail(fmt.Sprintf("%s has already been released.", memberLabel(target)))
	case t.LeadSessionID != caller && target.ReportsTo != caller:
		return nil, control.Fail(fmt.Sprintf("%s does not report to you. Ask the lead.", memberLabel(target)))
	}
	asked := askedAgent(args)
	if asked.AdapterID == "" {
		return nil, control.Fail("Name the agent to put on it, from list_agents.")
	}
	o, _ := h.app.orchestratorMeta(t.ID)
	pick, err := h.app.pickForRole(o, h.app.seatRole(target), asked)
	if err != nil {
		return nil, toolErr(err)
	}
	if err := h.app.reassignMember(o, target, pick, argString(args, "prompt")); err != nil {
		return nil, toolErr(err)
	}
	out := map[string]any{"ok": true, "orchestratorId": t.ID, "memberId": target.SessionID, "agent": pick.AdapterID}
	if pick.Model != "" {
		out["model"] = pick.Model
	}
	return out, nil
}
