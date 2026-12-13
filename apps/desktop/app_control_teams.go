package main

import (
	"fmt"
	"strings"
	"time"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/managed"
	"qterm/internal/sessionlaunch"
	"qterm/internal/teams"
)

func argStrings(args map[string]any, key string) []string {
	raw, ok := args[key]
	if !ok || raw == nil {
		return nil
	}
	switch list := raw.(type) {
	case []string:
		out := make([]string, 0, len(list))
		for _, s := range list {
			if s = strings.TrimSpace(s); s != "" {
				out = append(out, s)
			}
		}
		return out
	case []any:
		out := make([]string, 0, len(list))
		for _, item := range list {
			if s, ok := item.(string); ok {
				if s = strings.TrimSpace(s); s != "" {
					out = append(out, s)
				}
			}
		}
		return out
	default:
		return nil
	}
}

func (h *controlHost) callerTeamAndSeat(caller, requestedTeamID string) (TeamDTO, config.TeamMemberMeta, error) {
	requestedTeamID = strings.TrimSpace(requestedTeamID)
	list := h.app.ListTeams()
	for _, t := range list {
		if requestedTeamID != "" && t.ID != requestedTeamID {
			continue
		}
		for _, m := range t.Members {
			if m.SessionID == caller {
				return t, m, nil
			}
		}
		if t.LeadSessionID == caller {
			return t, config.TeamMemberMeta{
				TeamID: t.ID, SessionID: caller, Role: managed.LeadRoleName,
				Name: t.Title + " · lead", State: "active",
			}, nil
		}
	}
	return TeamDTO{}, config.TeamMemberMeta{}, control.Fail("You are not part of a team, so team tools do not apply to this session.")
}

func findTeamMember(t TeamDTO, memberID string) (config.TeamMemberMeta, bool) {
	memberID = strings.TrimSpace(memberID)
	for _, m := range t.Members {
		if m.SessionID == memberID {
			return m, true
		}
	}
	return config.TeamMemberMeta{}, false
}

func (h *controlHost) TeamRoster(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerTeamAndSeat(caller, argString(args, "teamId"))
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
		members = append(members, entry)
	}
	return map[string]any{
		"teamId":        t.ID,
		"title":         t.Title,
		"brief":         t.Brief,
		"plan":          t.Plan,
		"summary":       t.Summary,
		"projectId":     t.ProjectID,
		"leadSessionId": t.LeadSessionID,
		"status":        t.Status,
		"approvalMode":  t.ApprovalMode,
		"members":       members,
	}, nil
}

func (h *controlHost) TeamMessage(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerTeamAndSeat(caller, argString(args, "teamId"))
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
	target, ok := findTeamMember(t, to)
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
	framed := teams.FormatTeamMessage(kind, me.Role, me.Name, body, argStrings(args, "artifacts"))
	if err := h.app.submitPrompt(target.SessionID, framed); err != nil {
		return nil, control.Fail(err.Error())
	}
	h.app.recordTeamMessage(teams.MessageRecord{
		TeamID:        t.ID,
		FromSessionID: me.SessionID,
		ToSessionID:   target.SessionID,
		FromName:      me.Name,
		ToName:        target.Name,
		Kind:          teams.MessageKindMessage,
		Body:          body,
	})
	return map[string]any{"ok": true, "teamId": t.ID, "to": target.SessionID, "deliveredTo": target.Name, "kind": kind}, nil
}

func (h *controlHost) TeamReport(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerTeamAndSeat(caller, argString(args, "teamId"))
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
			_ = h.app.SetTeamMemberState(t.ID, me.SessionID, "done")
		} else if kind == "blocked" {
			_ = h.app.SetTeamMemberState(t.ID, me.SessionID, "blocked")
		}
	}
	recipientID := strings.TrimSpace(me.ReportsTo)
	if recipientID == "" {
		recipientID = t.LeadSessionID
	}
	reportedTo := "the user"
	reportedToID := ""
	if recipientID != "" && recipientID != me.SessionID {
		if target, ok := findTeamMember(t, recipientID); ok && target.State != "dismissed" {
			framed := teams.FormatTeamMessage(kind, me.Role, me.Name, body, argStrings(args, "artifacts"))
			if err := h.app.submitPrompt(target.SessionID, framed); err != nil {
				return nil, control.Fail(err.Error())
			}
			reportedTo = target.Name
			reportedToID = target.SessionID
		}
	}
	h.app.recordTeamMessage(teams.MessageRecord{
		TeamID:        t.ID,
		FromSessionID: me.SessionID,
		ToSessionID:   reportedToID,
		FromName:      me.Name,
		ToName:        reportedTo,
		Kind:          teams.MessageKindReport,
		Body:          body,
	})
	return map[string]any{
		"ok":         true,
		"teamId":     t.ID,
		"kind":       kind,
		"reportedTo": reportedTo,
	}, nil
}

func (h *controlHost) TeamInterrupt(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerTeamAndSeat(caller, argString(args, "teamId"))
	if err != nil {
		return nil, err
	}
	if t.LeadSessionID != caller {
		return nil, control.Fail("Only the team lead can interrupt a teammate.")
	}
	memberID := argString(args, "memberId")
	if memberID == "" {
		memberID = argString(args, "sessionId")
	}
	reason := argString(args, "reason")
	if memberID == "" || reason == "" {
		return nil, control.Fail("Need memberId and reason.")
	}
	if memberID == caller {
		return nil, control.Fail("You cannot interrupt yourself.")
	}
	target, ok := findTeamMember(t, memberID)
	if !ok {
		return nil, control.Fail("No such member on this team. Use team_roster to see who is.")
	}
	if target.State == "dismissed" {
		return nil, control.Fail(fmt.Sprintf("%s has already been released.", target.Name))
	}
	_ = h.app.interruptAgent(target.SessionID)
	framed := teams.FormatTeamMessage("interrupt", me.Role, me.Name, reason, nil)
	if err := h.app.submitPrompt(target.SessionID, framed); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "teamId": t.ID, "interrupted": target.Name, "memberId": target.SessionID}, nil
}

func (h *controlHost) TeamDismiss(caller string, args map[string]any) (any, error) {
	t, _, err := h.callerTeamAndSeat(caller, argString(args, "teamId"))
	if err != nil {
		return nil, err
	}
	if t.LeadSessionID != caller {
		return nil, control.Fail("Only the team lead can dismiss a teammate.")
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
	target, ok := findTeamMember(t, memberID)
	if !ok {
		return nil, control.Fail("No such member on this team. Use team_roster to see who is.")
	}
	if target.Role == managed.LeadRoleName {
		return nil, control.Fail("The team lead cannot be dismissed.")
	}
	if err := h.app.SetTeamMemberState(t.ID, target.SessionID, "dismissed"); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{
		"ok":        true,
		"teamId":    t.ID,
		"dismissed": target.Name,
		"memberId":  target.SessionID,
		"readOnly":  true,
	}, nil
}

func (h *controlHost) TeamUpdatePlan(caller string, args map[string]any) (any, error) {
	t, _, err := h.callerTeamAndSeat(caller, argString(args, "teamId"))
	if err != nil {
		return nil, err
	}
	if t.LeadSessionID != caller {
		return nil, control.Fail("Only the team lead can update the team plan or status.")
	}
	planRaw, hasPlan := args["plan"].(string)
	briefRaw, hasBrief := args["brief"].(string)
	statusRaw, hasStatus := args["status"].(string)
	if !hasPlan && !hasBrief && !hasStatus {
		return nil, control.Fail("Provide plan, brief, or status to update.")
	}
	nextStatus := strings.TrimSpace(statusRaw)
	if hasStatus && nextStatus != teams.StatusActive && nextStatus != teams.StatusPaused {
		return nil, control.Fail("Status must be active or paused. Use team_finish to close the team.")
	}
	var updated config.TeamMeta
	found := false
	_ = h.app.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Teams {
			if cfg.Teams[i].ID != t.ID {
				continue
			}
			found = true
			if hasPlan {
				cfg.Teams[i].Plan = strings.TrimSpace(planRaw)
			}
			if hasBrief {
				cfg.Teams[i].Brief = strings.TrimSpace(briefRaw)
			}
			if hasStatus {
				cfg.Teams[i].Status = nextStatus
			}
			updated = cfg.Teams[i]
			return
		}
	})
	if !found {
		return nil, control.Fail("Team not found.")
	}
	if h.app.app != nil {
		h.app.emit("teams:changed")
	}
	return map[string]any{
		"ok":     true,
		"teamId": updated.ID,
		"status": updated.Status,
		"plan":   updated.Plan,
		"brief":  updated.Brief,
	}, nil
}

func (h *controlHost) TeamRequestGate(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerTeamAndSeat(caller, argString(args, "teamId"))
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
	checkpoint := argString(args, "checkpoint")
	gate, err := h.app.RequestTeamGate(t.ID, caller, checkpoint, summary)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{
		"ok": true, "gateId": gate.ID, "teamId": gate.TeamID,
		"checkpoint": gate.Checkpoint, "decision": gate.Decision,
	}, nil
}

func (h *controlHost) TeamFinish(caller string, args map[string]any) (any, error) {
	t, _, err := h.callerTeamAndSeat(caller, argString(args, "teamId"))
	if err != nil {
		return nil, err
	}
	if t.LeadSessionID != caller {
		return nil, control.Fail("Only the lead can finish a team.")
	}
	summary := argString(args, "summary")
	if summary == "" {
		return nil, control.Fail("Need a summary.")
	}
	var toDismiss []string
	ok := false
	_ = h.app.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Teams {
			if cfg.Teams[i].ID != t.ID {
				continue
			}
			cfg.Teams[i].Status = teams.StatusDone
			cfg.Teams[i].Summary = summary
			cfg.Teams[i].EndedAt = time.Now().UnixMilli()
			ok = true
			break
		}
		if !ok {
			return
		}
		for i := range cfg.TeamMembers {
			m := &cfg.TeamMembers[i]
			if m.TeamID == t.ID && m.Role != managed.LeadRoleName && m.State != "dismissed" {
				m.State = "dismissed"
				if m.SessionID != "" {
					toDismiss = append(toDismiss, m.SessionID)
				}
			}
		}
		h.app.rejectOpenGatesLocked(cfg, t.ID, "The team finished.")
	})
	if !ok {
		return nil, control.Fail("Team not found.")
	}
	for _, sid := range toDismiss {
		h.app.dismissMemberSession(sid)
	}
	if h.app.app != nil {
		h.app.emit("teams:changed")
		h.app.emit("sessions:changed")
	}
	return map[string]any{
		"ok":        true,
		"teamId":    t.ID,
		"status":    teams.StatusDone,
		"summary":   summary,
		"dismissed": len(toDismiss),
	}, nil
}

func (h *controlHost) TeamHire(caller string, args map[string]any) (any, error) {
	t, me, err := h.callerTeamAndSeat(caller, argString(args, "teamId"))
	if err != nil {
		return nil, err
	}
	if t.LeadSessionID != caller {
		return nil, control.Fail("Only the lead can hire members.")
	}
	if t.Status == teams.StatusDone || t.Status == teams.StatusCancelled || t.Status == teams.StatusArchived {
		return nil, control.Fail("This team is already closed.")
	}
	roleKey := argString(args, "role")
	title := argString(args, "title")
	charter := argString(args, "charter")
	if roleKey == "" || title == "" || charter == "" {
		return nil, control.Fail("Need role, title, and charter.")
	}
	var teamMeta config.TeamMeta
	for _, tm := range h.app.store.Get().Teams {
		if tm.ID == t.ID {
			teamMeta = tm
			break
		}
	}
	allowed := h.app.teamAllowedRoles(teamMeta)
	var matched *teams.RoleSpec
	wanted := strings.ToLower(roleKey)
	for i := range allowed {
		r := &allowed[i]
		if r.ID == roleKey || strings.EqualFold(r.Name, wanted) || strings.EqualFold(r.Label, wanted) {
			matched = r
			break
		}
	}
	if matched == nil {
		names := make([]string, 0, len(allowed))
		for _, r := range allowed {
			names = append(names, r.Name)
		}
		return nil, control.Fail(fmt.Sprintf("Role %q is not available on this team. Available roles: %s.", roleKey, strings.Join(names, ", ")))
	}
	adapterID := argString(args, "adapterId")
	if adapterID == "" {
		adapterID = h.app.defaultAdapterID()
	}
	sess, err := h.app.createAgentSession(sessionlaunch.Spec{
		ProjectID: t.ProjectID,
		Name:      title,
		AdapterID: adapterID,
		View:      sessionlaunch.ViewChat,
		ParentID:  t.LeadSessionID,
		CreatedBy: "team",
	})
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	member := config.TeamMemberMeta{
		TeamID:    t.ID,
		SessionID: sess.ID,
		Role:      matched.Name,
		RoleID:    matched.ID,
		Name:      title,
		Charter:   charter,
		ReportsTo: caller,
		Writes:    matched.Writes,
		AdapterID: adapterID,
		State:     "active",
	}
	_ = h.app.store.Update(func(cfg *config.AppConfig) {
		cfg.TeamMembers = append(cfg.TeamMembers, member)
	})
	_ = h.app.submitPrompt(sess.ID, teams.FormatTeamCharter(title, charter, me.Name))
	if h.app.app != nil {
		h.app.emit("teams:changed")
		h.app.emit("sessions:changed")
	}
	return map[string]any{
		"ok":        true,
		"memberId":  sess.ID,
		"sessionId": sess.ID,
		"role":      matched.Name,
		"roleId":    matched.ID,
		"writes":    matched.Writes,
		"title":     title,
		"teamId":    t.ID,
	}, nil
}
