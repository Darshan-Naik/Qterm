package main

import (
	"fmt"
	"strings"
	"time"

	"qterm/internal/config"
	"qterm/internal/managed"
	"qterm/internal/orchestrators"
	"qterm/internal/project"
	"qterm/internal/prompttext"
	"qterm/internal/sessionlaunch"

	"github.com/google/uuid"
)

// OrchestratorMemberInput is one seat when creating an orchestrator.
type OrchestratorMemberInput struct {
	Role      string `json:"role"`
	RoleID    string `json:"roleId,omitempty"`
	Name      string `json:"name"`
	AdapterID string `json:"adapterId"`
}

// CreateOrchestratorInput creates a lead + optional members, each on a chosen agent.
// The lead starts on the brief and hires from the roster (roleIds; empty =
// every enabled role). Model and effort apply to the orchestrator's sessions on its
// agent (adapterId, else the lead's).
type CreateOrchestratorInput struct {
	Title     string `json:"title"`
	Brief     string `json:"brief,omitempty"`
	ProjectID string `json:"projectId"`
	// Cwd is a worktree of the project to work in instead of its own folder.
	Cwd          string   `json:"cwd,omitempty"`
	ApprovalMode string   `json:"approvalMode,omitempty"`
	RoleIDs      []string `json:"roleIds,omitempty"`
	// RememberRoles keeps that pick for the project's next orchestrators.
	RememberRoles bool                      `json:"rememberRoles,omitempty"`
	AdapterID     string                    `json:"adapterId,omitempty"`
	Model         string                    `json:"model,omitempty"`
	Effort        string                    `json:"effort,omitempty"`
	Lead          OrchestratorMemberInput   `json:"lead"`
	Members       []OrchestratorMemberInput `json:"members"`
}

// OrchestratorDTO is an orchestrator plus its members and open gate for the rail.
type OrchestratorDTO struct {
	ID            string                          `json:"id"`
	Title         string                          `json:"title"`
	Brief         string                          `json:"brief,omitempty"`
	Plan          string                          `json:"plan,omitempty"`
	Summary       string                          `json:"summary,omitempty"`
	ProjectID     string                          `json:"projectId,omitempty"`
	Cwd           string                          `json:"cwd,omitempty"`
	LeadSessionID string                          `json:"leadSessionId,omitempty"`
	Status        string                          `json:"status"`
	ApprovalMode  string                          `json:"approvalMode,omitempty"`
	RoleIDs       []string                        `json:"roleIds,omitempty"`
	AdapterID     string                          `json:"adapterId,omitempty"`
	Model         string                          `json:"model,omitempty"`
	Effort        string                          `json:"effort,omitempty"`
	CreatedAt     int64                           `json:"createdAt,omitempty"`
	EndedAt       int64                           `json:"endedAt,omitempty"`
	EndedReason   string                          `json:"endedReason,omitempty"`
	ArchivedAt    int64                           `json:"archivedAt,omitempty"`
	Members       []config.OrchestratorMemberMeta `json:"members"`
	OpenGate      *config.OrchestratorGateMeta    `json:"openGate,omitempty"`
	// MissingSkills lists members still owing a skill their role requires.
	MissingSkills []OrchestratorMissingSkills `json:"missingSkills,omitempty"`
}

// OrchestratorMissingSkills is one member's outstanding required skills.
type OrchestratorMissingSkills struct {
	SessionID string   `json:"sessionId"`
	Name      string   `json:"name"`
	Skills    []string `json:"skills"`
}

func (a *App) orchestratorDTO(t config.OrchestratorMeta, cfg config.AppConfig) OrchestratorDTO {
	dto := OrchestratorDTO{
		ID: t.ID, Title: t.Title, Brief: t.Brief, Plan: t.Plan, Summary: t.Summary,
		ProjectID: t.ProjectID, Cwd: t.Cwd, LeadSessionID: t.LeadSessionID, Status: t.Status,
		ApprovalMode: t.ApprovalMode, RoleIDs: append([]string(nil), t.RoleIDs...),
		AdapterID: t.AdapterID, Model: t.Model, Effort: t.Effort,
		EndedAt: t.EndedAt, EndedReason: t.EndedReason, ArchivedAt: t.ArchivedAt,
		Members: []config.OrchestratorMemberMeta{},
	}
	if !t.CreatedAt.IsZero() {
		dto.CreatedAt = t.CreatedAt.UnixMilli()
	}
	if dto.ApprovalMode == "" {
		dto.ApprovalMode = orchestrators.ApprovalAutonomous
	}
	for _, m := range cfg.OrchestratorMembers {
		if m.OrchestratorID == t.ID {
			dto.Members = append(dto.Members, m)
			if missing := orchestrators.MissingSkills(m.SkillsRequired, m.SkillsSeen); len(missing) > 0 {
				dto.MissingSkills = append(dto.MissingSkills, OrchestratorMissingSkills{SessionID: m.SessionID, Name: memberLabel(m), Skills: missing})
			}
		}
	}
	for i := range cfg.OrchestratorGates {
		g := cfg.OrchestratorGates[i]
		if g.OrchestratorID == t.ID && g.Decision == "" {
			gate := g
			dto.OpenGate = &gate
			break
		}
	}
	return dto
}

// ListOrchestrators returns orchestrators with nested members for the rail.
func (a *App) ListOrchestrators() []OrchestratorDTO {
	if a.store == nil {
		return []OrchestratorDTO{}
	}
	cfg := a.store.Get()
	out := make([]OrchestratorDTO, 0, len(cfg.Orchestrators))
	for _, t := range cfg.Orchestrators {
		out = append(out, a.orchestratorDTO(t, cfg))
	}
	return out
}

// CreateOrchestrator starts an orchestrator: a lead on the brief, free to hire from the
// roster. The lead's first turn says the work out loud, so it starts working
// rather than waiting at a prompt.
func (a *App) CreateOrchestrator(input CreateOrchestratorInput) (OrchestratorDTO, error) {
	brief := strings.TrimSpace(input.Brief)
	title := strings.TrimSpace(input.Title)
	if title == "" {
		title = orchestratorTitleFromBrief(brief)
	}
	if title == "" {
		return OrchestratorDTO{}, fmt.Errorf("an orchestrator needs a brief")
	}
	projectID := strings.TrimSpace(input.ProjectID)
	if projectID == "" || projectID == project.HomeID {
		projectID = project.HomeID
	}
	approval := strings.TrimSpace(input.ApprovalMode)
	if approval != orchestrators.ApprovalGated {
		approval = orchestrators.ApprovalAutonomous
	}
	library := a.orchestratorRoleLibrary()
	enabled := orchestrators.EnabledRoles(library)
	wanted := map[string]bool{}
	for _, id := range input.RoleIDs {
		if id = strings.TrimSpace(id); id != "" {
			wanted[id] = true
		}
	}
	roleIDs := []string{}
	hireable := 0
	for _, r := range enabled {
		if r.Name != orchestrators.LeadRoleName && len(wanted) > 0 && !wanted[r.ID] && !wanted[r.Name] {
			continue
		}
		roleIDs = append(roleIDs, r.ID)
		if r.Name != orchestrators.LeadRoleName {
			hireable++
		}
	}
	if hireable == 0 && len(input.Members) == 0 {
		return OrchestratorDTO{}, fmt.Errorf("an orchestrator needs at least one role besides the lead")
	}
	if input.RememberRoles {
		a.rememberOrchestratorRoles(projectID, enabled, roleIDs)
	}
	leadSpec, ok := orchestrators.FindRole(library, orchestrators.LeadRoleID)
	if !ok {
		leadSpec = orchestrators.RoleSpec{ID: orchestrators.LeadRoleID, Name: orchestrators.LeadRoleName, Label: "Lead"}
	}

	leadAdapter := strings.TrimSpace(input.Lead.AdapterID)
	if leadAdapter == "" {
		leadAdapter = strings.TrimSpace(input.AdapterID)
	}
	leadAdapter, err := a.crewAdapter(leadAdapter)
	if err != nil {
		return OrchestratorDTO{}, err
	}
	cwd := strings.TrimSpace(input.Cwd)
	if cwd != "" && !isDir(cwd) {
		return OrchestratorDTO{}, fmt.Errorf("that worktree is not there any more")
	}
	leadName := strings.TrimSpace(input.Lead.Name)
	if leadName == "" {
		leadName = title + " · lead"
	}
	orchestratorID := uuid.NewString()
	if len(orchestratorID) > 8 {
		orchestratorID = orchestratorID[:8]
	}
	lead, err := a.createAgentSessionWarm(sessionlaunch.Spec{
		ProjectID: projectID,
		Cwd:       cwd,
		Name:      leadName,
		NameFixed: true,
		AdapterID: leadAdapter,
		View:      sessionlaunch.ViewChat,
	}, false)
	if err != nil {
		return OrchestratorDTO{}, err
	}
	now := time.Now().UnixMilli()
	leadSeat := config.OrchestratorMemberMeta{
		OrchestratorID: orchestratorID, SessionID: lead.ID, Role: managed.LeadRoleName,
		RoleID: orchestrators.LeadRoleID, Name: leadName, Charter: brief, AdapterID: leadAdapter, State: "active",
		Writes: leadSpec.Writes, SkillsRequired: orchestrators.CleanStringList(leadSpec.RequiredSkills), HiredAt: now,
	}
	orchestrator := config.OrchestratorMeta{
		ID: orchestratorID, Title: title, Brief: brief,
		ProjectID: projectID, Cwd: cwd, LeadSessionID: lead.ID,
		Status: orchestrators.StatusActive, ApprovalMode: approval,
		RoleIDs: roleIDs, CreatedAt: time.Now(),
		AdapterID: leadAdapter, Model: strings.TrimSpace(input.Model), Effort: strings.TrimSpace(input.Effort),
	}
	// The orchestrator and the lead's seat are on record before its chat starts: the
	// chat reads its role, prompt and read-only flag from them.
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Orchestrators = append(cfg.Orchestrators, orchestrator)
		cfg.OrchestratorMembers = append(cfg.OrchestratorMembers, leadSeat)
	})
	a.applyOrchestratorChoices(orchestrator, lead.ID, leadAdapter)
	if brief != "" {
		a.logOrchestrator(orchestratorID, orchestrators.MessageKindBrief, nil, &leadSeat, brief, nil)
	}

	// Seats picked up front start idle, waiting on the lead.
	for _, seat := range input.Members {
		a.addOrchestratorSeat(orchestrator, lead.ID, leadSeat, seat)
	}

	if brief != "" {
		// Said out loud even though the brief is in the standing prompt: a
		// first turn that only says "start" sends the lead looking for a
		// spec it won't find.
		_ = a.submitPrompt(lead.ID, "Start the work.\n\n"+brief+"\n\nRead enough of the repo to size the work, then hire the team you need.")
	} else {
		a.warmChat(lead.ID)
	}
	if a.app != nil {
		a.emit("orchestrators:changed")
		a.emit("sessions:changed")
	}
	return a.orchestratorDTO(orchestrator, a.store.Get()), nil
}

// orchestratorTitleFromBrief names an orchestrator after the first line of its brief.
func orchestratorTitleFromBrief(brief string) string {
	line := strings.TrimSpace(strings.SplitN(prompttext.Readable(brief), "\n", 2)[0])
	const max = 48
	if r := []rune(line); len(r) > max {
		line = strings.TrimSpace(string(r[:max-1])) + "…"
	}
	return line
}

// addOrchestratorSeat creates a member picked when the orchestrator was made.
func (a *App) addOrchestratorSeat(orchestrator config.OrchestratorMeta, leadID string, lead config.OrchestratorMemberMeta, seat OrchestratorMemberInput) {
	library := a.orchestratorRoleLibrary()
	adapter := strings.TrimSpace(seat.AdapterID)
	if adapter == "" {
		adapter = orchestrator.AdapterID
	}
	adapter, err := a.crewAdapter(adapter)
	if err != nil {
		return
	}
	roleKey := strings.TrimSpace(seat.RoleID)
	if roleKey == "" {
		roleKey = strings.TrimSpace(seat.Role)
	}
	spec, ok := orchestrators.FindRole(library, roleKey)
	if !ok || spec.Name == orchestrators.LeadRoleName {
		if roleKey == "" || roleKey == managed.LeadRoleName {
			return
		}
		spec = orchestrators.RoleSpec{Name: roleKey, Label: roleKey}
	}
	name := strings.TrimSpace(seat.Name)
	if name == "" {
		name = orchestrator.Title + " · " + strings.ToLower(spec.Label)
	}
	sess, err := a.createAgentSession(sessionlaunch.Spec{
		ProjectID: orchestrator.ProjectID, Cwd: orchestrator.Cwd, Name: name, NameFixed: true, AdapterID: adapter,
		View: sessionlaunch.ViewChat, ParentID: leadID, CreatedBy: "orchestrator",
	})
	if err != nil {
		return
	}
	member := config.OrchestratorMemberMeta{
		OrchestratorID: orchestrator.ID, SessionID: sess.ID, Role: spec.Name, RoleID: spec.ID,
		Name: name, ReportsTo: leadID, Writes: spec.Writes, AdapterID: adapter, State: "active",
		SkillsRequired: orchestrators.CleanStringList(spec.RequiredSkills), HiredAt: time.Now().UnixMilli(),
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.OrchestratorMembers = append(cfg.OrchestratorMembers, member)
	})
	a.applyOrchestratorChoices(orchestrator, sess.ID, adapter)
	a.logOrchestrator(orchestrator.ID, orchestrators.MessageKindHire, &lead, &member, "Hired as "+spec.Label+".", nil)
	a.warmChat(sess.ID)
}

// SetOrchestratorMemberState updates a member's orchestration state. Releasing a
// member ("dismissed") ends its agent for good while its session and history
// stay readable (read-only) until the orchestrator is deleted.
func (a *App) SetOrchestratorMemberState(orchestratorID, sessionID, state string) error {
	orchestratorID = strings.TrimSpace(orchestratorID)
	sessionID = strings.TrimSpace(sessionID)
	state = strings.TrimSpace(state)
	if orchestratorID == "" || sessionID == "" || state == "" {
		return fmt.Errorf("orchestrator, session, and state required")
	}
	seat, ok := seatBySession(a.orchestratorSeats(orchestratorID), sessionID)
	if !ok {
		return fmt.Errorf("member not found")
	}
	if state == "dismissed" {
		if isLeadSeat(seat) {
			return fmt.Errorf("the lead cannot be dismissed")
		}
		return a.releaseOrchestratorMember(orchestratorID, sessionID, "", "")
	}
	a.updateSeat(orchestratorID, sessionID, func(m *config.OrchestratorMemberMeta) { m.State = state })
	if a.app != nil {
		a.emit("orchestrators:changed")
	}
	return nil
}

// dismissMemberSession ends a released member's agent and everything still
// live in its chat (approvals, queued messages, background tasks), keeping
// the session and its timeline readable.
func (a *App) dismissMemberSession(sessionID string) {
	if sessionID == "" {
		return
	}
	_ = a.interruptAgent(sessionID)
	a.closeACP(sessionID)
	if a.chat != nil {
		a.chat.ReleaseLive(sessionID)
		a.chat.SetWorking(sessionID, false)
	}
	// Its face goes still: a released member is never shown working.
	a.activity.Forget(sessionID)
}

// orchestratorAllowedRoles returns the hireable roles permitted on orchestrator t.
func (a *App) orchestratorAllowedRoles(t config.OrchestratorMeta) []orchestrators.RoleSpec {
	enabled := orchestrators.EnabledRoles(a.orchestratorRoleLibrary())
	if len(t.RoleIDs) == 0 {
		out := make([]orchestrators.RoleSpec, 0, len(enabled))
		for _, r := range enabled {
			if r.Name != managed.LeadRoleName {
				out = append(out, r)
			}
		}
		return out
	}
	allow := make(map[string]bool, len(t.RoleIDs))
	for _, id := range t.RoleIDs {
		allow[id] = true
	}
	out := make([]orchestrators.RoleSpec, 0, len(enabled))
	for _, r := range enabled {
		if r.Name == managed.LeadRoleName {
			continue
		}
		if allow[r.ID] || allow[r.Name] {
			out = append(out, r)
		}
	}
	return out
}

// PauseOrchestrator holds delivery: interrupts members and marks the orchestrator paused.
func (a *App) PauseOrchestrator(orchestratorID string) error {
	orchestratorID = strings.TrimSpace(orchestratorID)
	if orchestratorID == "" {
		return fmt.Errorf("orchestrator not found")
	}
	var sessionIDs, gateIDs []string
	ok := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Orchestrators {
			if cfg.Orchestrators[i].ID != orchestratorID {
				continue
			}
			if cfg.Orchestrators[i].Status != orchestrators.StatusActive && cfg.Orchestrators[i].Status != orchestrators.StatusAwaitingApproval {
				return
			}
			cfg.Orchestrators[i].Status = orchestrators.StatusPaused
			ok = true
			break
		}
		if !ok {
			return
		}
		for _, m := range cfg.OrchestratorMembers {
			if m.OrchestratorID == orchestratorID && m.State != "dismissed" && m.SessionID != "" {
				sessionIDs = append(sessionIDs, m.SessionID)
			}
		}
		gateIDs = a.rejectOpenGatesLocked(cfg, orchestratorID, "The orchestrator was paused.")
	})
	if !ok {
		return fmt.Errorf("orchestrator is not running")
	}
	a.releaseGateWaiters(gateIDs, orchestrators.GateRejected, "The orchestrator was paused.")
	a.gateSettled(orchestratorID)
	for _, sid := range sessionIDs {
		_ = a.interruptAgent(sid)
	}
	a.logOrchestrator(orchestratorID, orchestrators.MessageKindNote, nil, nil, "Paused by the user.", nil)
	if a.app != nil {
		a.emit("orchestrators:changed")
	}
	return nil
}

// ResumeOrchestrator continues a paused orchestrator and nudges the lead.
func (a *App) ResumeOrchestrator(orchestratorID string) error {
	orchestratorID = strings.TrimSpace(orchestratorID)
	if orchestratorID == "" {
		return fmt.Errorf("orchestrator not found")
	}
	var leadSession string
	ok := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Orchestrators {
			if cfg.Orchestrators[i].ID != orchestratorID {
				continue
			}
			if cfg.Orchestrators[i].Status != orchestrators.StatusPaused {
				return
			}
			cfg.Orchestrators[i].Status = orchestrators.StatusActive
			leadSession = cfg.Orchestrators[i].LeadSessionID
			ok = true
			return
		}
	})
	if !ok {
		return fmt.Errorf("orchestrator is not paused")
	}
	a.logOrchestrator(orchestratorID, orchestrators.MessageKindNote, nil, nil, "Resumed by the user.", nil)
	if leadSession != "" {
		_ = a.submitPrompt(leadSession, "The orchestrator was resumed. Pick up where you left off.")
	}
	if a.app != nil {
		a.emit("orchestrators:changed")
	}
	return nil
}

// RequestOrchestratorGate parks a gated orchestrator for human approval.
func (a *App) RequestOrchestratorGate(orchestratorID, sessionID, checkpoint, summary string) (config.OrchestratorGateMeta, error) {
	orchestratorID = strings.TrimSpace(orchestratorID)
	sessionID = strings.TrimSpace(sessionID)
	checkpoint = strings.TrimSpace(checkpoint)
	summary = strings.TrimSpace(summary)
	if orchestratorID == "" {
		return config.OrchestratorGateMeta{}, fmt.Errorf("orchestrator required")
	}
	if checkpoint == "" {
		checkpoint = "checkpoint"
	}
	if summary == "" {
		return config.OrchestratorGateMeta{}, fmt.Errorf("a gate needs a summary")
	}

	var gate config.OrchestratorGateMeta
	errMsg := ""
	_ = a.store.Update(func(cfg *config.AppConfig) {
		var orchestrator *config.OrchestratorMeta
		for i := range cfg.Orchestrators {
			if cfg.Orchestrators[i].ID == orchestratorID {
				orchestrator = &cfg.Orchestrators[i]
				break
			}
		}
		if orchestrator == nil {
			errMsg = "orchestrator not found"
			return
		}
		if orchestrator.ApprovalMode != orchestrators.ApprovalGated {
			// Autonomous: auto-approve and return a decided gate.
			id := uuid.NewString()
			if len(id) > 8 {
				id = id[:8]
			}
			now := time.Now().UnixMilli()
			gate = config.OrchestratorGateMeta{
				ID: id, OrchestratorID: orchestratorID, SessionID: sessionID,
				Checkpoint: checkpoint, Summary: summary, At: now,
				Decision: orchestrators.GateApproved, Note: "autonomous orchestrator", DecidedAt: now,
			}
			cfg.OrchestratorGates = append(cfg.OrchestratorGates, gate)
			return
		}
		id := uuid.NewString()
		if len(id) > 8 {
			id = id[:8]
		}
		gate = config.OrchestratorGateMeta{
			ID: id, OrchestratorID: orchestratorID, SessionID: sessionID,
			Checkpoint: checkpoint, Summary: summary, At: time.Now().UnixMilli(),
		}
		cfg.OrchestratorGates = append(cfg.OrchestratorGates, gate)
		orchestrator.Status = orchestrators.StatusAwaitingApproval
		if sessionID != "" {
			for i := range cfg.OrchestratorMembers {
				if cfg.OrchestratorMembers[i].OrchestratorID == orchestratorID && cfg.OrchestratorMembers[i].SessionID == sessionID {
					cfg.OrchestratorMembers[i].State = "blocked"
					break
				}
			}
		}
	})
	if errMsg != "" {
		return config.OrchestratorGateMeta{}, fmt.Errorf("%s", errMsg)
	}
	asker, _ := seatBySession(a.orchestratorSeats(orchestratorID), sessionID)
	if gate.Decision != "" {
		a.logOrchestrator(orchestratorID, orchestrators.MessageKindGateDecision, &asker, nil, checkpoint+": approved automatically (autonomous orchestrator).", nil)
	} else {
		a.logOrchestrator(orchestratorID, orchestrators.MessageKindGateRequest, &asker, nil, checkpoint+": "+summary, nil)
	}
	if a.app != nil {
		a.emit("orchestrators:changed")
	}
	return gate, nil
}

// ResolveOrchestratorGateDecision is the Wails payload for approving or rejecting a gate.
type ResolveOrchestratorGateDecision struct {
	GateID   string `json:"gateId"`
	Decision string `json:"decision"`
	Note     string `json:"note,omitempty"`
}

// ResolveOrchestratorGate answers an open approval gate.
func (a *App) ResolveOrchestratorGate(input ResolveOrchestratorGateDecision) error {
	decision := strings.TrimSpace(input.Decision)
	if decision != orchestrators.GateApproved && decision != orchestrators.GateRejected {
		return fmt.Errorf("decision must be approved or rejected")
	}
	return a.decideOrchestratorGate(strings.TrimSpace(input.GateID), decision, strings.TrimSpace(input.Note))
}

// decideOrchestratorGate records a gate's decision and hands it to the tool call
// waiting on it. A gate nobody is waiting on (asked before a restart) gets
// the decision as a message instead.
func (a *App) decideOrchestratorGate(gateID, decision, note string) error {
	if gateID == "" {
		return fmt.Errorf("gate required")
	}
	var gate config.OrchestratorGateMeta
	ok := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.OrchestratorGates {
			g := &cfg.OrchestratorGates[i]
			if g.ID != gateID || g.Decision != "" {
				continue
			}
			g.Decision = decision
			g.Note = note
			g.DecidedAt = time.Now().UnixMilli()
			gate = *g
			// Back to running only from awaiting-approval, once no gate is left: one
			// answered after the orchestrator was paused or cancelled must not
			// revive it.
			for j := range cfg.Orchestrators {
				if cfg.Orchestrators[j].ID == g.OrchestratorID && cfg.Orchestrators[j].Status == orchestrators.StatusAwaitingApproval &&
					!orchestrators.Gated(cfg.OrchestratorGates, g.OrchestratorID) {
					cfg.Orchestrators[j].Status = orchestrators.StatusActive
					break
				}
			}
			if g.SessionID != "" && !orchestrators.AtGate(cfg.OrchestratorGates, g.OrchestratorID, g.SessionID) {
				for j := range cfg.OrchestratorMembers {
					m := &cfg.OrchestratorMembers[j]
					if m.OrchestratorID == g.OrchestratorID && m.SessionID == g.SessionID && m.State == "blocked" {
						m.State = "active"
						break
					}
				}
			}
			ok = true
			return
		}
	})
	if !ok {
		return fmt.Errorf("that approval has already been answered")
	}
	msg := gate.Checkpoint + ": " + decision + "."
	if note != "" {
		msg += " " + note
	}
	asker, _ := seatBySession(a.orchestratorSeats(gate.OrchestratorID), gate.SessionID)
	a.logOrchestrator(gate.OrchestratorID, orchestrators.MessageKindGateDecision, nil, &asker, msg, nil)
	if ch, waiting := a.gateWaiters.take(gateID); waiting {
		ch <- orchestratorGateAnswer{Decision: decision, Note: note}
	} else if gate.SessionID != "" {
		a.tellMember(gate.OrchestratorID, gate.SessionID, msg)
	}
	a.gateSettled(gate.OrchestratorID)
	if a.app != nil {
		a.emit("orchestrators:changed")
	}
	return nil
}

// SetOrchestratorApprovalMode switches autonomous vs gated for a live orchestrator.
func (a *App) SetOrchestratorApprovalMode(orchestratorID, mode string) error {
	orchestratorID = strings.TrimSpace(orchestratorID)
	mode = strings.TrimSpace(mode)
	if mode != orchestrators.ApprovalGated {
		mode = orchestrators.ApprovalAutonomous
	}
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Orchestrators {
			if cfg.Orchestrators[i].ID != orchestratorID {
				continue
			}
			cfg.Orchestrators[i].ApprovalMode = mode
			found = true
			return
		}
	})
	if !found {
		return fmt.Errorf("orchestrator not found")
	}
	if a.app != nil {
		a.emit("orchestrators:changed")
	}
	return nil
}

// DeleteOrchestrator removes an orchestrator and closes its sessions.
func (a *App) DeleteOrchestrator(orchestratorID string) error {
	orchestratorID = strings.TrimSpace(orchestratorID)
	if orchestratorID == "" {
		return fmt.Errorf("orchestrator not found")
	}
	_ = a.cancelOrchestrator(orchestratorID, "Deleted by the user.")
	a.withdraw(orchestratorTabID(orchestratorID))
	var sessionIDs []string
	_ = a.store.Update(func(cfg *config.AppConfig) {
		keptOrchestrators := cfg.Orchestrators[:0]
		for _, t := range cfg.Orchestrators {
			if t.ID == orchestratorID {
				continue
			}
			keptOrchestrators = append(keptOrchestrators, t)
		}
		cfg.Orchestrators = keptOrchestrators
		keptMembers := cfg.OrchestratorMembers[:0]
		for _, m := range cfg.OrchestratorMembers {
			if m.OrchestratorID == orchestratorID {
				if m.SessionID != "" {
					sessionIDs = append(sessionIDs, m.SessionID)
				}
				continue
			}
			keptMembers = append(keptMembers, m)
		}
		cfg.OrchestratorMembers = keptMembers
		keptGates := cfg.OrchestratorGates[:0]
		for _, g := range cfg.OrchestratorGates {
			if g.OrchestratorID == orchestratorID {
				continue
			}
			keptGates = append(keptGates, g)
		}
		cfg.OrchestratorGates = keptGates
	})
	for _, sid := range sessionIDs {
		a.removeSessionMeta(sid)
		a.stopSession(sid)
	}
	// The log stays on disk: it is the only durable account of the team.
	if ms := a.orchestratorMessageStore(); ms != nil {
		ms.Forget(orchestratorID)
	}
	if a.app != nil {
		a.emit("orchestrators:changed")
		a.emit("sessions:changed")
	}
	return nil
}

func (a *App) orchestratorMessageStore() *orchestrators.MessageStore {
	if a.store == nil {
		return nil
	}
	a.orchestratorMessagesMu.Lock()
	defer a.orchestratorMessagesMu.Unlock()
	if a.orchestratorMessages == nil {
		a.orchestratorMessages = orchestrators.NewMessageStore(a.store.DataDir())
	}
	return a.orchestratorMessages
}

func (a *App) recordOrchestratorMessage(rec orchestrators.MessageRecord) orchestrators.MessageRecord {
	if ms := a.orchestratorMessageStore(); ms != nil {
		if saved, err := ms.Append(rec); err == nil {
			rec = saved
		}
	}
	if a.app != nil {
		a.emit("orchestrator:message", rec)
	}
	return rec
}

// ListOrchestratorMessages returns the coordination message log for an orchestrator.
func (a *App) ListOrchestratorMessages(orchestratorID string) []orchestrators.MessageRecord {
	ms := a.orchestratorMessageStore()
	if ms == nil {
		return []orchestrators.MessageRecord{}
	}
	return ms.List(orchestratorID)
}

// SendOrchestratorMessage delivers a direct unframed user message to a team member, or
// a relay instruction asking that member to pass the message to relayToSessionID.
func (a *App) SendOrchestratorMessage(orchestratorID, toSessionID, body, relayToSessionID string) error {
	orchestratorID = strings.TrimSpace(orchestratorID)
	toSessionID = strings.TrimSpace(toSessionID)
	body = strings.TrimSpace(body)
	relayToSessionID = strings.TrimSpace(relayToSessionID)
	if orchestratorID == "" || toSessionID == "" || body == "" {
		return fmt.Errorf("orchestrator, recipient, and message body are required")
	}
	var orchestrator *OrchestratorDTO
	for _, t := range a.ListOrchestrators() {
		if t.ID == orchestratorID {
			cp := t
			orchestrator = &cp
			break
		}
	}
	if orchestrator == nil {
		return fmt.Errorf("orchestrator not found")
	}
	target, ok := findOrchestratorMember(*orchestrator, toSessionID)
	if !ok {
		return fmt.Errorf("member not found on this team")
	}
	if target.State == "dismissed" {
		return fmt.Errorf("%s has already been released", target.Name)
	}

	prompt := body
	kind := orchestrators.MessageKindUser
	if relayToSessionID != "" {
		if relayToSessionID == toSessionID {
			return fmt.Errorf("cannot relay a message to the same member")
		}
		relayTarget, ok := findOrchestratorMember(*orchestrator, relayToSessionID)
		if !ok {
			return fmt.Errorf("relay target not found on this team")
		}
		if relayTarget.State == "dismissed" {
			return fmt.Errorf("%s has already been released", relayTarget.Name)
		}
		prompt = orchestrators.RelayInstruction(relayTarget.SessionID, relayTarget.Name, relayTarget.Role, body)
		kind = orchestrators.MessageKindRelay
	}

	if err := a.submitPrompt(target.SessionID, prompt); err != nil {
		return err
	}
	a.recordOrchestratorMessage(orchestrators.MessageRecord{
		OrchestratorID:   orchestrator.ID,
		ToSessionID:      target.SessionID,
		FromName:         "User",
		ToName:           target.Name,
		Kind:             kind,
		Body:             body,
		RelayToSessionID: relayToSessionID,
	})
	return nil
}

// ListOrchestratorRoles returns the seeded roles library including extended metadata.
func (a *App) ListOrchestratorRoles() []orchestrators.Role {
	return a.orchestratorRoleLibrary()
}

// SaveOrchestratorRole updates or inserts one role (built-ins cannot be deleted).
func (a *App) SaveOrchestratorRole(role config.OrchestratorRoleMeta) (config.OrchestratorRoleMeta, error) {
	spec := orchestrators.Role{
		ID:           role.ID,
		Name:         role.Name,
		Label:        role.Label,
		Description:  role.Description,
		SystemPrompt: role.SystemPrompt,
		Writes:       role.Writes,
		BuiltIn:      role.BuiltIn,
		Enabled:      role.Enabled,
	}
	// Preserve any extended metadata already saved for this role ID.
	if a.store != nil && strings.TrimSpace(role.ID) != "" {
		if ex, ok := orchestrators.LoadRoleExtras(a.store.DataDir())[strings.TrimSpace(role.ID)]; ok {
			spec.Icon = ex.Icon
			spec.RequiredSkills = ex.RequiredSkills
			spec.Resources = ex.Resources
		}
	}
	saved, err := a.SaveCustomOrchestratorRole(spec)
	if err != nil {
		return config.OrchestratorRoleMeta{}, err
	}
	return roleSpecToMeta(saved), nil
}

// SaveCustomOrchestratorRole updates or inserts a full orchestrators.Role including icon,
// required skills, and resource references.
func (a *App) SaveCustomOrchestratorRole(role orchestrators.Role) (orchestrators.Role, error) {
	if a.store == nil {
		return orchestrators.Role{}, fmt.Errorf("store is not ready")
	}
	id := strings.TrimSpace(role.ID)
	name := strings.TrimSpace(role.Name)
	label := strings.TrimSpace(role.Label)
	if name == "" {
		return orchestrators.Role{}, fmt.Errorf("a role needs a name")
	}
	if label == "" {
		label = name
	}
	name = strings.ToLower(strings.ReplaceAll(name, " ", "-"))
	if id == "" {
		id = "custom-" + name
	}
	role.ID = id
	role.Name = name
	role.Label = label
	role.Description = strings.TrimSpace(role.Description)
	role.SystemPrompt = strings.TrimSpace(role.SystemPrompt)
	role.Icon = strings.TrimSpace(role.Icon)
	role.RequiredSkills = orchestrators.CleanStringList(role.RequiredSkills)
	role.Resources = orchestrators.CleanStringList(role.Resources)
	if role.ID == orchestrators.LeadRoleID || role.Name == orchestrators.LeadRoleName {
		role.Enabled = true
		role.BuiltIn = true
		role.Name = orchestrators.LeadRoleName
	}
	var saved orchestrators.Role
	_ = a.store.Update(func(cfg *config.AppConfig) {
		lib := a.orchestratorRoleLibraryFrom(cfg.OrchestratorRoles)
		found := false
		for i := range lib {
			if lib[i].ID == role.ID {
				prev := lib[i]
				lib[i] = orchestrators.RoleSpec{
					ID: role.ID, Name: role.Name, Label: role.Label,
					Description: role.Description, SystemPrompt: role.SystemPrompt,
					Icon: role.Icon, RequiredSkills: role.RequiredSkills, Resources: role.Resources,
					Writes: role.Writes, BuiltIn: prev.BuiltIn || role.BuiltIn, Enabled: role.Enabled,
				}
				if lib[i].ID == orchestrators.LeadRoleID {
					lib[i].Enabled = true
					lib[i].BuiltIn = true
					lib[i].Name = orchestrators.LeadRoleName
				}
				found = true
				saved = lib[i]
				break
			}
		}
		if !found {
			spec := orchestrators.RoleSpec{
				ID: role.ID, Name: role.Name, Label: role.Label,
				Description: role.Description, SystemPrompt: role.SystemPrompt,
				Icon: role.Icon, RequiredSkills: role.RequiredSkills, Resources: role.Resources,
				Writes: role.Writes, BuiltIn: false, Enabled: role.Enabled,
			}
			lib = append(lib, spec)
			saved = spec
		}
		cfg.OrchestratorRoles = roleSpecsToMeta(lib)
	})
	extras := orchestrators.LoadRoleExtras(a.store.DataDir())
	if saved.Icon != "" || len(saved.RequiredSkills) > 0 || len(saved.Resources) > 0 {
		extras[saved.ID] = orchestrators.RoleExtra{
			Icon:           saved.Icon,
			RequiredSkills: saved.RequiredSkills,
			Resources:      saved.Resources,
		}
	} else {
		delete(extras, saved.ID)
	}
	_ = orchestrators.SaveRoleExtras(a.store.DataDir(), extras)
	if a.app != nil {
		a.emit("orchestrators:changed")
	}
	return saved, nil
}

// DeleteOrchestratorRole removes a custom role from the library. Built-in roles cannot
// be deleted.
func (a *App) DeleteOrchestratorRole(id string) error {
	if a.store == nil {
		return fmt.Errorf("store is not ready")
	}
	id = strings.TrimSpace(id)
	if id == "" {
		return fmt.Errorf("role id is required")
	}
	var delErr error
	_ = a.store.Update(func(cfg *config.AppConfig) {
		lib := a.orchestratorRoleLibraryFrom(cfg.OrchestratorRoles)
		next, err := orchestrators.DeleteRole(lib, id)
		if err != nil {
			delErr = err
			return
		}
		cfg.OrchestratorRoles = roleSpecsToMeta(next)
	})
	if delErr != nil {
		return delErr
	}
	extras := orchestrators.LoadRoleExtras(a.store.DataDir())
	if _, ok := extras[id]; ok {
		delete(extras, id)
		_ = orchestrators.SaveRoleExtras(a.store.DataDir(), extras)
	}
	if a.app != nil {
		a.emit("orchestrators:changed")
	}
	return nil
}

// ResetOrchestratorRole restores a built-in role to its shipped text.
func (a *App) ResetOrchestratorRole(roleID string) (config.OrchestratorRoleMeta, error) {
	roleID = strings.TrimSpace(roleID)
	shipped, ok := orchestrators.FindRole(orchestrators.BuiltInRoles(), roleID)
	if !ok || !shipped.BuiltIn {
		return config.OrchestratorRoleMeta{}, fmt.Errorf("only built-in roles can be reset")
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		lib := a.orchestratorRoleLibraryFrom(cfg.OrchestratorRoles)
		for i := range lib {
			if lib[i].ID == shipped.ID {
				enabled := lib[i].Enabled
				lib[i] = shipped
				if shipped.ID == orchestrators.LeadRoleID {
					lib[i].Enabled = true
				} else {
					lib[i].Enabled = enabled
				}
				break
			}
		}
		cfg.OrchestratorRoles = roleSpecsToMeta(lib)
	})
	if a.store != nil {
		extras := orchestrators.LoadRoleExtras(a.store.DataDir())
		if _, ok := extras[shipped.ID]; ok {
			delete(extras, shipped.ID)
			_ = orchestrators.SaveRoleExtras(a.store.DataDir(), extras)
		}
	}
	if a.app != nil {
		a.emit("orchestrators:changed")
	}
	return roleSpecToMeta(shipped), nil
}

func (a *App) orchestratorRoleLibrary() []orchestrators.RoleSpec {
	if a.store == nil {
		return orchestrators.BuiltInRoles()
	}
	roles := a.orchestratorRoleLibraryFrom(a.store.Get().OrchestratorRoles)
	return orchestrators.ApplyRoleExtras(roles, orchestrators.LoadRoleExtras(a.store.DataDir()))
}

func (a *App) orchestratorRoleLibraryFrom(stored []config.OrchestratorRoleMeta) []orchestrators.RoleSpec {
	specs := make([]orchestrators.RoleSpec, 0, len(stored))
	for _, m := range stored {
		specs = append(specs, orchestrators.RoleSpec{
			ID: m.ID, Name: m.Name, Label: m.Label, Description: m.Description,
			SystemPrompt: m.SystemPrompt, Writes: m.Writes, BuiltIn: m.BuiltIn, Enabled: m.Enabled,
		})
	}
	return orchestrators.SeedRoles(specs)
}

func roleSpecToMeta(s orchestrators.RoleSpec) config.OrchestratorRoleMeta {
	return config.OrchestratorRoleMeta{
		ID: s.ID, Name: s.Name, Label: s.Label, Description: s.Description,
		SystemPrompt: s.SystemPrompt, Writes: s.Writes, BuiltIn: s.BuiltIn, Enabled: s.Enabled,
	}
}

func roleSpecsToMeta(specs []orchestrators.RoleSpec) []config.OrchestratorRoleMeta {
	out := make([]config.OrchestratorRoleMeta, 0, len(specs))
	for _, s := range specs {
		out = append(out, roleSpecToMeta(s))
	}
	return out
}

// rejectOpenGatesLocked rejects an orchestrator's open gates and returns their ids so
// the caller can release the tool calls waiting on them.
func (a *App) rejectOpenGatesLocked(cfg *config.AppConfig, orchestratorID, note string) []string {
	var ids []string
	now := time.Now().UnixMilli()
	for i := range cfg.OrchestratorGates {
		g := &cfg.OrchestratorGates[i]
		if g.OrchestratorID != orchestratorID || g.Decision != "" {
			continue
		}
		g.Decision = orchestrators.GateRejected
		g.Note = note
		g.DecidedAt = now
		ids = append(ids, g.ID)
		if g.SessionID != "" {
			for j := range cfg.OrchestratorMembers {
				if cfg.OrchestratorMembers[j].OrchestratorID == orchestratorID && cfg.OrchestratorMembers[j].SessionID == g.SessionID && cfg.OrchestratorMembers[j].State == "blocked" {
					cfg.OrchestratorMembers[j].State = "active"
				}
			}
		}
	}
	return ids
}
