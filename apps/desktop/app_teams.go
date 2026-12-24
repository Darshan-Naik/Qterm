package main

import (
	"fmt"
	"strings"
	"time"

	"qterm/internal/config"
	"qterm/internal/managed"
	"qterm/internal/project"
	"qterm/internal/sessionlaunch"
	"qterm/internal/teams"

	"github.com/google/uuid"
)

// TeamMemberInput is one seat when creating a team.
type TeamMemberInput struct {
	Role      string `json:"role"`
	RoleID    string `json:"roleId,omitempty"`
	Name      string `json:"name"`
	AdapterID string `json:"adapterId"`
}

// CreateTeamInput creates a lead + optional members, each on a chosen agent.
// The lead starts on the brief and hires from the roster (roleIds; empty =
// every enabled role). Model and effort apply to the team's sessions on its
// agent (adapterId, else the lead's).
type CreateTeamInput struct {
	Title     string `json:"title"`
	Brief     string `json:"brief,omitempty"`
	ProjectID string `json:"projectId"`
	// Cwd is a worktree of the project to work in instead of its own folder.
	Cwd          string   `json:"cwd,omitempty"`
	ApprovalMode string   `json:"approvalMode,omitempty"`
	RoleIDs      []string `json:"roleIds,omitempty"`
	// RememberRoles keeps that pick for the project's next teams.
	RememberRoles bool              `json:"rememberRoles,omitempty"`
	AdapterID     string            `json:"adapterId,omitempty"`
	Model         string            `json:"model,omitempty"`
	Effort        string            `json:"effort,omitempty"`
	Lead          TeamMemberInput   `json:"lead"`
	Members       []TeamMemberInput `json:"members"`
}

// TeamDTO is a team plus its members and open gate for the rail.
type TeamDTO struct {
	ID            string                  `json:"id"`
	Title         string                  `json:"title"`
	Brief         string                  `json:"brief,omitempty"`
	Plan          string                  `json:"plan,omitempty"`
	Summary       string                  `json:"summary,omitempty"`
	ProjectID     string                  `json:"projectId,omitempty"`
	Cwd           string                  `json:"cwd,omitempty"`
	LeadSessionID string                  `json:"leadSessionId,omitempty"`
	Status        string                  `json:"status"`
	ApprovalMode  string                  `json:"approvalMode,omitempty"`
	RoleIDs       []string                `json:"roleIds,omitempty"`
	AdapterID     string                  `json:"adapterId,omitempty"`
	Model         string                  `json:"model,omitempty"`
	Effort        string                  `json:"effort,omitempty"`
	CreatedAt     int64                   `json:"createdAt,omitempty"`
	EndedAt       int64                   `json:"endedAt,omitempty"`
	EndedReason   string                  `json:"endedReason,omitempty"`
	ArchivedAt    int64                   `json:"archivedAt,omitempty"`
	Members       []config.TeamMemberMeta `json:"members"`
	OpenGate      *config.TeamGateMeta    `json:"openGate,omitempty"`
	// MissingSkills lists members still owing a skill their role requires.
	MissingSkills []TeamMissingSkills `json:"missingSkills,omitempty"`
}

// TeamMissingSkills is one member's outstanding required skills.
type TeamMissingSkills struct {
	SessionID string   `json:"sessionId"`
	Name      string   `json:"name"`
	Skills    []string `json:"skills"`
}

func (a *App) teamDTO(t config.TeamMeta, cfg config.AppConfig) TeamDTO {
	dto := TeamDTO{
		ID: t.ID, Title: t.Title, Brief: t.Brief, Plan: t.Plan, Summary: t.Summary,
		ProjectID: t.ProjectID, Cwd: t.Cwd, LeadSessionID: t.LeadSessionID, Status: t.Status,
		ApprovalMode: t.ApprovalMode, RoleIDs: append([]string(nil), t.RoleIDs...),
		AdapterID: t.AdapterID, Model: t.Model, Effort: t.Effort,
		EndedAt: t.EndedAt, EndedReason: t.EndedReason, ArchivedAt: t.ArchivedAt,
		Members: []config.TeamMemberMeta{},
	}
	if !t.CreatedAt.IsZero() {
		dto.CreatedAt = t.CreatedAt.UnixMilli()
	}
	if dto.ApprovalMode == "" {
		dto.ApprovalMode = teams.ApprovalAutonomous
	}
	for _, m := range cfg.TeamMembers {
		if m.TeamID == t.ID {
			dto.Members = append(dto.Members, m)
			if missing := teams.MissingSkills(m.SkillsRequired, m.SkillsSeen); len(missing) > 0 {
				dto.MissingSkills = append(dto.MissingSkills, TeamMissingSkills{SessionID: m.SessionID, Name: memberLabel(m), Skills: missing})
			}
		}
	}
	for i := range cfg.TeamGates {
		g := cfg.TeamGates[i]
		if g.TeamID == t.ID && g.Decision == "" {
			gate := g
			dto.OpenGate = &gate
			break
		}
	}
	return dto
}

// ListTeams returns teams with nested members for the rail.
func (a *App) ListTeams() []TeamDTO {
	if a.store == nil {
		return []TeamDTO{}
	}
	cfg := a.store.Get()
	out := make([]TeamDTO, 0, len(cfg.Teams))
	for _, t := range cfg.Teams {
		out = append(out, a.teamDTO(t, cfg))
	}
	return out
}

// CreateTeam starts a team: a lead on the brief, free to hire from the
// roster. The lead's first turn says the work out loud, so it starts working
// rather than waiting at a prompt.
func (a *App) CreateTeam(input CreateTeamInput) (TeamDTO, error) {
	brief := strings.TrimSpace(input.Brief)
	title := strings.TrimSpace(input.Title)
	if title == "" {
		title = teamTitleFromBrief(brief)
	}
	if title == "" {
		return TeamDTO{}, fmt.Errorf("a team needs a brief")
	}
	projectID := strings.TrimSpace(input.ProjectID)
	if projectID == "" || projectID == project.HomeID {
		projectID = project.HomeID
	}
	approval := strings.TrimSpace(input.ApprovalMode)
	if approval != teams.ApprovalGated {
		approval = teams.ApprovalAutonomous
	}
	library := a.teamRoleLibrary()
	enabled := teams.EnabledRoles(library)
	wanted := map[string]bool{}
	for _, id := range input.RoleIDs {
		if id = strings.TrimSpace(id); id != "" {
			wanted[id] = true
		}
	}
	roleIDs := []string{}
	hireable := 0
	for _, r := range enabled {
		if r.Name != teams.LeadRoleName && len(wanted) > 0 && !wanted[r.ID] && !wanted[r.Name] {
			continue
		}
		roleIDs = append(roleIDs, r.ID)
		if r.Name != teams.LeadRoleName {
			hireable++
		}
	}
	if hireable == 0 && len(input.Members) == 0 {
		return TeamDTO{}, fmt.Errorf("a team needs at least one role besides the lead")
	}
	if input.RememberRoles {
		a.rememberTeamRoles(projectID, enabled, roleIDs)
	}
	leadSpec, ok := teams.FindRole(library, teams.LeadRoleID)
	if !ok {
		leadSpec = teams.RoleSpec{ID: teams.LeadRoleID, Name: teams.LeadRoleName, Label: "Lead"}
	}

	leadAdapter := strings.TrimSpace(input.Lead.AdapterID)
	if leadAdapter == "" {
		leadAdapter = strings.TrimSpace(input.AdapterID)
	}
	leadAdapter, err := a.crewAdapter(leadAdapter)
	if err != nil {
		return TeamDTO{}, err
	}
	cwd := strings.TrimSpace(input.Cwd)
	if cwd != "" && !isDir(cwd) {
		return TeamDTO{}, fmt.Errorf("that worktree is not there any more")
	}
	leadName := strings.TrimSpace(input.Lead.Name)
	if leadName == "" {
		leadName = title + " · lead"
	}
	teamID := uuid.NewString()
	if len(teamID) > 8 {
		teamID = teamID[:8]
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
		return TeamDTO{}, err
	}
	now := time.Now().UnixMilli()
	leadSeat := config.TeamMemberMeta{
		TeamID: teamID, SessionID: lead.ID, Role: managed.LeadRoleName,
		RoleID: teams.LeadRoleID, Name: leadName, Charter: brief, AdapterID: leadAdapter, State: "active",
		Writes: leadSpec.Writes, SkillsRequired: teams.CleanStringList(leadSpec.RequiredSkills), HiredAt: now,
	}
	team := config.TeamMeta{
		ID: teamID, Title: title, Brief: brief,
		ProjectID: projectID, Cwd: cwd, LeadSessionID: lead.ID,
		Status: teams.StatusActive, ApprovalMode: approval,
		RoleIDs: roleIDs, CreatedAt: time.Now(),
		AdapterID: leadAdapter, Model: strings.TrimSpace(input.Model), Effort: strings.TrimSpace(input.Effort),
	}
	// The team and the lead's seat are on record before its chat starts: the
	// chat reads its role, prompt and read-only flag from them.
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Teams = append(cfg.Teams, team)
		cfg.TeamMembers = append(cfg.TeamMembers, leadSeat)
	})
	a.applyTeamChoices(team, lead.ID, leadAdapter)
	if brief != "" {
		a.logTeam(teamID, teams.MessageKindBrief, nil, &leadSeat, brief, nil)
	}

	// Seats picked up front start idle, waiting on the lead.
	for _, seat := range input.Members {
		a.addTeamSeat(team, lead.ID, leadSeat, seat)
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
		a.emit("teams:changed")
		a.emit("sessions:changed")
	}
	return a.teamDTO(team, a.store.Get()), nil
}

// teamTitleFromBrief names a team after the first line of its brief.
func teamTitleFromBrief(brief string) string {
	line := strings.TrimSpace(strings.SplitN(brief, "\n", 2)[0])
	const max = 48
	if r := []rune(line); len(r) > max {
		line = strings.TrimSpace(string(r[:max-1])) + "…"
	}
	return line
}

// addTeamSeat creates a member picked when the team was made.
func (a *App) addTeamSeat(team config.TeamMeta, leadID string, lead config.TeamMemberMeta, seat TeamMemberInput) {
	library := a.teamRoleLibrary()
	adapter := strings.TrimSpace(seat.AdapterID)
	if adapter == "" {
		adapter = team.AdapterID
	}
	adapter, err := a.crewAdapter(adapter)
	if err != nil {
		return
	}
	roleKey := strings.TrimSpace(seat.RoleID)
	if roleKey == "" {
		roleKey = strings.TrimSpace(seat.Role)
	}
	spec, ok := teams.FindRole(library, roleKey)
	if !ok || spec.Name == teams.LeadRoleName {
		if roleKey == "" || roleKey == managed.LeadRoleName {
			return
		}
		spec = teams.RoleSpec{Name: roleKey, Label: roleKey}
	}
	name := strings.TrimSpace(seat.Name)
	if name == "" {
		name = team.Title + " · " + strings.ToLower(spec.Label)
	}
	sess, err := a.createAgentSession(sessionlaunch.Spec{
		ProjectID: team.ProjectID, Cwd: team.Cwd, Name: name, NameFixed: true, AdapterID: adapter,
		View: sessionlaunch.ViewChat, ParentID: leadID, CreatedBy: "team",
	})
	if err != nil {
		return
	}
	member := config.TeamMemberMeta{
		TeamID: team.ID, SessionID: sess.ID, Role: spec.Name, RoleID: spec.ID,
		Name: name, ReportsTo: leadID, Writes: spec.Writes, AdapterID: adapter, State: "active",
		SkillsRequired: teams.CleanStringList(spec.RequiredSkills), HiredAt: time.Now().UnixMilli(),
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.TeamMembers = append(cfg.TeamMembers, member)
	})
	a.applyTeamChoices(team, sess.ID, adapter)
	a.logTeam(team.ID, teams.MessageKindHire, &lead, &member, "Hired as "+spec.Label+".", nil)
	a.warmChat(sess.ID)
}

// SetTeamMemberState updates a member's orchestration state. Releasing a
// member ("dismissed") ends its agent for good while its session and history
// stay readable (read-only) until the team is deleted.
func (a *App) SetTeamMemberState(teamID, sessionID, state string) error {
	teamID = strings.TrimSpace(teamID)
	sessionID = strings.TrimSpace(sessionID)
	state = strings.TrimSpace(state)
	if teamID == "" || sessionID == "" || state == "" {
		return fmt.Errorf("team, session, and state required")
	}
	seat, ok := seatBySession(a.teamSeats(teamID), sessionID)
	if !ok {
		return fmt.Errorf("member not found")
	}
	if state == "dismissed" {
		if isLeadSeat(seat) {
			return fmt.Errorf("the team lead cannot be dismissed")
		}
		return a.releaseTeamMember(teamID, sessionID, "", "")
	}
	a.updateSeat(teamID, sessionID, func(m *config.TeamMemberMeta) { m.State = state })
	if a.app != nil {
		a.emit("teams:changed")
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

// teamAllowedRoles returns the hireable roles permitted on team t.
func (a *App) teamAllowedRoles(t config.TeamMeta) []teams.RoleSpec {
	enabled := teams.EnabledRoles(a.teamRoleLibrary())
	if len(t.RoleIDs) == 0 {
		out := make([]teams.RoleSpec, 0, len(enabled))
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
	out := make([]teams.RoleSpec, 0, len(enabled))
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

// PauseTeam holds delivery: interrupts members and marks the team paused.
func (a *App) PauseTeam(teamID string) error {
	teamID = strings.TrimSpace(teamID)
	if teamID == "" {
		return fmt.Errorf("team not found")
	}
	var sessionIDs, gateIDs []string
	ok := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Teams {
			if cfg.Teams[i].ID != teamID {
				continue
			}
			if cfg.Teams[i].Status != teams.StatusActive && cfg.Teams[i].Status != teams.StatusAwaitingApproval {
				return
			}
			cfg.Teams[i].Status = teams.StatusPaused
			ok = true
			break
		}
		if !ok {
			return
		}
		for _, m := range cfg.TeamMembers {
			if m.TeamID == teamID && m.State != "dismissed" && m.SessionID != "" {
				sessionIDs = append(sessionIDs, m.SessionID)
			}
		}
		gateIDs = a.rejectOpenGatesLocked(cfg, teamID, "The team was paused.")
	})
	if !ok {
		return fmt.Errorf("team is not running")
	}
	a.releaseGateWaiters(gateIDs, teams.GateRejected, "The team was paused.")
	for _, sid := range sessionIDs {
		_ = a.interruptAgent(sid)
	}
	a.logTeam(teamID, teams.MessageKindNote, nil, nil, "Paused by the user.", nil)
	if a.app != nil {
		a.emit("teams:changed")
	}
	return nil
}

// ResumeTeam continues a paused team and nudges the lead.
func (a *App) ResumeTeam(teamID string) error {
	teamID = strings.TrimSpace(teamID)
	if teamID == "" {
		return fmt.Errorf("team not found")
	}
	var leadSession string
	ok := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Teams {
			if cfg.Teams[i].ID != teamID {
				continue
			}
			if cfg.Teams[i].Status != teams.StatusPaused {
				return
			}
			cfg.Teams[i].Status = teams.StatusActive
			leadSession = cfg.Teams[i].LeadSessionID
			ok = true
			return
		}
	})
	if !ok {
		return fmt.Errorf("team is not paused")
	}
	a.logTeam(teamID, teams.MessageKindNote, nil, nil, "Resumed by the user.", nil)
	if leadSession != "" {
		_ = a.submitPrompt(leadSession, "The team was resumed. Pick up where you left off.")
	}
	if a.app != nil {
		a.emit("teams:changed")
	}
	return nil
}

// RequestTeamGate parks a gated team for human approval.
func (a *App) RequestTeamGate(teamID, sessionID, checkpoint, summary string) (config.TeamGateMeta, error) {
	teamID = strings.TrimSpace(teamID)
	sessionID = strings.TrimSpace(sessionID)
	checkpoint = strings.TrimSpace(checkpoint)
	summary = strings.TrimSpace(summary)
	if teamID == "" {
		return config.TeamGateMeta{}, fmt.Errorf("team required")
	}
	if checkpoint == "" {
		checkpoint = "checkpoint"
	}
	if summary == "" {
		return config.TeamGateMeta{}, fmt.Errorf("a gate needs a summary")
	}

	var gate config.TeamGateMeta
	errMsg := ""
	_ = a.store.Update(func(cfg *config.AppConfig) {
		var team *config.TeamMeta
		for i := range cfg.Teams {
			if cfg.Teams[i].ID == teamID {
				team = &cfg.Teams[i]
				break
			}
		}
		if team == nil {
			errMsg = "team not found"
			return
		}
		if team.ApprovalMode != teams.ApprovalGated {
			// Autonomous: auto-approve and return a decided gate.
			id := uuid.NewString()
			if len(id) > 8 {
				id = id[:8]
			}
			now := time.Now().UnixMilli()
			gate = config.TeamGateMeta{
				ID: id, TeamID: teamID, SessionID: sessionID,
				Checkpoint: checkpoint, Summary: summary, At: now,
				Decision: teams.GateApproved, Note: "autonomous team", DecidedAt: now,
			}
			cfg.TeamGates = append(cfg.TeamGates, gate)
			return
		}
		for _, g := range cfg.TeamGates {
			if g.TeamID == teamID && g.Decision == "" {
				errMsg = "this team already has an open gate"
				return
			}
		}
		id := uuid.NewString()
		if len(id) > 8 {
			id = id[:8]
		}
		gate = config.TeamGateMeta{
			ID: id, TeamID: teamID, SessionID: sessionID,
			Checkpoint: checkpoint, Summary: summary, At: time.Now().UnixMilli(),
		}
		cfg.TeamGates = append(cfg.TeamGates, gate)
		team.Status = teams.StatusAwaitingApproval
		if sessionID != "" {
			for i := range cfg.TeamMembers {
				if cfg.TeamMembers[i].TeamID == teamID && cfg.TeamMembers[i].SessionID == sessionID {
					cfg.TeamMembers[i].State = "blocked"
					break
				}
			}
		}
	})
	if errMsg != "" {
		return config.TeamGateMeta{}, fmt.Errorf("%s", errMsg)
	}
	asker, _ := seatBySession(a.teamSeats(teamID), sessionID)
	if gate.Decision != "" {
		a.logTeam(teamID, teams.MessageKindGateDecision, &asker, nil, checkpoint+": approved automatically (autonomous team).", nil)
	} else {
		a.logTeam(teamID, teams.MessageKindGateRequest, &asker, nil, checkpoint+": "+summary, nil)
	}
	if a.app != nil {
		a.emit("teams:changed")
	}
	return gate, nil
}

// ResolveTeamGateDecision is the Wails payload for approving or rejecting a gate.
type ResolveTeamGateDecision struct {
	GateID   string `json:"gateId"`
	Decision string `json:"decision"`
	Note     string `json:"note,omitempty"`
}

// ResolveTeamGate answers an open approval gate.
func (a *App) ResolveTeamGate(input ResolveTeamGateDecision) error {
	decision := strings.TrimSpace(input.Decision)
	if decision != teams.GateApproved && decision != teams.GateRejected {
		return fmt.Errorf("decision must be approved or rejected")
	}
	return a.decideTeamGate(strings.TrimSpace(input.GateID), decision, strings.TrimSpace(input.Note))
}

// decideTeamGate records a gate's decision and hands it to the tool call
// waiting on it. A gate nobody is waiting on (asked before a restart) gets
// the decision as a message instead.
func (a *App) decideTeamGate(gateID, decision, note string) error {
	if gateID == "" {
		return fmt.Errorf("gate required")
	}
	var gate config.TeamGateMeta
	ok := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.TeamGates {
			g := &cfg.TeamGates[i]
			if g.ID != gateID || g.Decision != "" {
				continue
			}
			g.Decision = decision
			g.Note = note
			g.DecidedAt = time.Now().UnixMilli()
			gate = *g
			// Back to running only from awaiting-approval: a gate answered
			// after the team was paused or cancelled must not revive it.
			for j := range cfg.Teams {
				if cfg.Teams[j].ID == g.TeamID && cfg.Teams[j].Status == teams.StatusAwaitingApproval {
					cfg.Teams[j].Status = teams.StatusActive
					break
				}
			}
			if g.SessionID != "" {
				for j := range cfg.TeamMembers {
					m := &cfg.TeamMembers[j]
					if m.TeamID == g.TeamID && m.SessionID == g.SessionID && m.State == "blocked" {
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
	asker, _ := seatBySession(a.teamSeats(gate.TeamID), gate.SessionID)
	a.logTeam(gate.TeamID, teams.MessageKindGateDecision, nil, &asker, msg, nil)
	if ch, waiting := a.gateWaiters.take(gateID); waiting {
		ch <- teamGateAnswer{Decision: decision, Note: note}
	} else if gate.SessionID != "" {
		a.tellMember(gate.TeamID, gate.SessionID, msg)
	}
	if a.app != nil {
		a.emit("teams:changed")
	}
	return nil
}

// SetTeamApprovalMode switches autonomous vs gated for a live team.
func (a *App) SetTeamApprovalMode(teamID, mode string) error {
	teamID = strings.TrimSpace(teamID)
	mode = strings.TrimSpace(mode)
	if mode != teams.ApprovalGated {
		mode = teams.ApprovalAutonomous
	}
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Teams {
			if cfg.Teams[i].ID != teamID {
				continue
			}
			cfg.Teams[i].ApprovalMode = mode
			found = true
			return
		}
	})
	if !found {
		return fmt.Errorf("team not found")
	}
	if a.app != nil {
		a.emit("teams:changed")
	}
	return nil
}

// DeleteTeam removes a team and closes its sessions.
func (a *App) DeleteTeam(teamID string) error {
	teamID = strings.TrimSpace(teamID)
	if teamID == "" {
		return fmt.Errorf("team not found")
	}
	_ = a.cancelTeam(teamID, "Deleted by the user.")
	var sessionIDs []string
	_ = a.store.Update(func(cfg *config.AppConfig) {
		keptTeams := cfg.Teams[:0]
		for _, t := range cfg.Teams {
			if t.ID == teamID {
				continue
			}
			keptTeams = append(keptTeams, t)
		}
		cfg.Teams = keptTeams
		keptMembers := cfg.TeamMembers[:0]
		for _, m := range cfg.TeamMembers {
			if m.TeamID == teamID {
				if m.SessionID != "" {
					sessionIDs = append(sessionIDs, m.SessionID)
				}
				continue
			}
			keptMembers = append(keptMembers, m)
		}
		cfg.TeamMembers = keptMembers
		keptGates := cfg.TeamGates[:0]
		for _, g := range cfg.TeamGates {
			if g.TeamID == teamID {
				continue
			}
			keptGates = append(keptGates, g)
		}
		cfg.TeamGates = keptGates
	})
	for _, sid := range sessionIDs {
		a.removeSessionMeta(sid)
		a.stopSession(sid)
	}
	// The log stays on disk: it is the only durable account of the team.
	if ms := a.teamMessageStore(); ms != nil {
		ms.Forget(teamID)
	}
	if a.app != nil {
		a.emit("teams:changed")
		a.emit("sessions:changed")
	}
	return nil
}

func (a *App) teamMessageStore() *teams.MessageStore {
	if a.store == nil {
		return nil
	}
	a.teamMessagesMu.Lock()
	defer a.teamMessagesMu.Unlock()
	if a.teamMessages == nil {
		a.teamMessages = teams.NewMessageStore(a.store.DataDir())
	}
	return a.teamMessages
}

func (a *App) recordTeamMessage(rec teams.MessageRecord) teams.MessageRecord {
	if ms := a.teamMessageStore(); ms != nil {
		if saved, err := ms.Append(rec); err == nil {
			rec = saved
		}
	}
	if a.app != nil {
		a.emit("team:message", rec)
	}
	return rec
}

// ListTeamMessages returns the coordination message log for a team.
func (a *App) ListTeamMessages(teamID string) []teams.MessageRecord {
	ms := a.teamMessageStore()
	if ms == nil {
		return []teams.MessageRecord{}
	}
	return ms.List(teamID)
}

// SendTeamMessage delivers a direct unframed user message to a team member, or
// a relay instruction asking that member to pass the message to relayToSessionID.
func (a *App) SendTeamMessage(teamID, toSessionID, body, relayToSessionID string) error {
	teamID = strings.TrimSpace(teamID)
	toSessionID = strings.TrimSpace(toSessionID)
	body = strings.TrimSpace(body)
	relayToSessionID = strings.TrimSpace(relayToSessionID)
	if teamID == "" || toSessionID == "" || body == "" {
		return fmt.Errorf("team, recipient, and message body are required")
	}
	var team *TeamDTO
	for _, t := range a.ListTeams() {
		if t.ID == teamID {
			cp := t
			team = &cp
			break
		}
	}
	if team == nil {
		return fmt.Errorf("team not found")
	}
	target, ok := findTeamMember(*team, toSessionID)
	if !ok {
		return fmt.Errorf("member not found on this team")
	}
	if target.State == "dismissed" {
		return fmt.Errorf("%s has already been released", target.Name)
	}

	prompt := body
	kind := teams.MessageKindUser
	if relayToSessionID != "" {
		if relayToSessionID == toSessionID {
			return fmt.Errorf("cannot relay a message to the same member")
		}
		relayTarget, ok := findTeamMember(*team, relayToSessionID)
		if !ok {
			return fmt.Errorf("relay target not found on this team")
		}
		if relayTarget.State == "dismissed" {
			return fmt.Errorf("%s has already been released", relayTarget.Name)
		}
		prompt = teams.RelayInstruction(relayTarget.Name, relayTarget.Role, body)
		kind = teams.MessageKindRelay
	}

	if err := a.submitPrompt(target.SessionID, prompt); err != nil {
		return err
	}
	a.recordTeamMessage(teams.MessageRecord{
		TeamID:           team.ID,
		ToSessionID:      target.SessionID,
		FromName:         "User",
		ToName:           target.Name,
		Kind:             kind,
		Body:             body,
		RelayToSessionID: relayToSessionID,
	})
	return nil
}

// ListTeamRoles returns the seeded roles library including extended metadata.
func (a *App) ListTeamRoles() []teams.Role {
	return a.teamRoleLibrary()
}

// SaveTeamRole updates or inserts one role (built-ins cannot be deleted).
func (a *App) SaveTeamRole(role config.TeamRoleMeta) (config.TeamRoleMeta, error) {
	spec := teams.Role{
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
		if ex, ok := teams.LoadRoleExtras(a.store.DataDir())[strings.TrimSpace(role.ID)]; ok {
			spec.Icon = ex.Icon
			spec.RequiredSkills = ex.RequiredSkills
			spec.Resources = ex.Resources
		}
	}
	saved, err := a.SaveCustomTeamRole(spec)
	if err != nil {
		return config.TeamRoleMeta{}, err
	}
	return roleSpecToMeta(saved), nil
}

// SaveCustomTeamRole updates or inserts a full teams.Role including icon,
// required skills, and resource references.
func (a *App) SaveCustomTeamRole(role teams.Role) (teams.Role, error) {
	if a.store == nil {
		return teams.Role{}, fmt.Errorf("store is not ready")
	}
	id := strings.TrimSpace(role.ID)
	name := strings.TrimSpace(role.Name)
	label := strings.TrimSpace(role.Label)
	if name == "" {
		return teams.Role{}, fmt.Errorf("a role needs a name")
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
	role.RequiredSkills = teams.CleanStringList(role.RequiredSkills)
	role.Resources = teams.CleanStringList(role.Resources)
	if role.ID == teams.LeadRoleID || role.Name == teams.LeadRoleName {
		role.Enabled = true
		role.BuiltIn = true
		role.Name = teams.LeadRoleName
	}
	var saved teams.Role
	_ = a.store.Update(func(cfg *config.AppConfig) {
		lib := a.teamRoleLibraryFrom(cfg.TeamRoles)
		found := false
		for i := range lib {
			if lib[i].ID == role.ID {
				prev := lib[i]
				lib[i] = teams.RoleSpec{
					ID: role.ID, Name: role.Name, Label: role.Label,
					Description: role.Description, SystemPrompt: role.SystemPrompt,
					Icon: role.Icon, RequiredSkills: role.RequiredSkills, Resources: role.Resources,
					Writes: role.Writes, BuiltIn: prev.BuiltIn || role.BuiltIn, Enabled: role.Enabled,
				}
				if lib[i].ID == teams.LeadRoleID {
					lib[i].Enabled = true
					lib[i].BuiltIn = true
					lib[i].Name = teams.LeadRoleName
				}
				found = true
				saved = lib[i]
				break
			}
		}
		if !found {
			spec := teams.RoleSpec{
				ID: role.ID, Name: role.Name, Label: role.Label,
				Description: role.Description, SystemPrompt: role.SystemPrompt,
				Icon: role.Icon, RequiredSkills: role.RequiredSkills, Resources: role.Resources,
				Writes: role.Writes, BuiltIn: false, Enabled: role.Enabled,
			}
			lib = append(lib, spec)
			saved = spec
		}
		cfg.TeamRoles = roleSpecsToMeta(lib)
	})
	extras := teams.LoadRoleExtras(a.store.DataDir())
	if saved.Icon != "" || len(saved.RequiredSkills) > 0 || len(saved.Resources) > 0 {
		extras[saved.ID] = teams.RoleExtra{
			Icon:           saved.Icon,
			RequiredSkills: saved.RequiredSkills,
			Resources:      saved.Resources,
		}
	} else {
		delete(extras, saved.ID)
	}
	_ = teams.SaveRoleExtras(a.store.DataDir(), extras)
	if a.app != nil {
		a.emit("teams:changed")
	}
	return saved, nil
}

// DeleteTeamRole removes a custom role from the library. Built-in roles cannot
// be deleted.
func (a *App) DeleteTeamRole(id string) error {
	if a.store == nil {
		return fmt.Errorf("store is not ready")
	}
	id = strings.TrimSpace(id)
	if id == "" {
		return fmt.Errorf("role id is required")
	}
	var delErr error
	_ = a.store.Update(func(cfg *config.AppConfig) {
		lib := a.teamRoleLibraryFrom(cfg.TeamRoles)
		next, err := teams.DeleteRole(lib, id)
		if err != nil {
			delErr = err
			return
		}
		cfg.TeamRoles = roleSpecsToMeta(next)
	})
	if delErr != nil {
		return delErr
	}
	extras := teams.LoadRoleExtras(a.store.DataDir())
	if _, ok := extras[id]; ok {
		delete(extras, id)
		_ = teams.SaveRoleExtras(a.store.DataDir(), extras)
	}
	if a.app != nil {
		a.emit("teams:changed")
	}
	return nil
}

// ResetTeamRole restores a built-in role to its shipped text.
func (a *App) ResetTeamRole(roleID string) (config.TeamRoleMeta, error) {
	roleID = strings.TrimSpace(roleID)
	shipped, ok := teams.FindRole(teams.BuiltInRoles(), roleID)
	if !ok || !shipped.BuiltIn {
		return config.TeamRoleMeta{}, fmt.Errorf("only built-in roles can be reset")
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		lib := a.teamRoleLibraryFrom(cfg.TeamRoles)
		for i := range lib {
			if lib[i].ID == shipped.ID {
				enabled := lib[i].Enabled
				lib[i] = shipped
				if shipped.ID == teams.LeadRoleID {
					lib[i].Enabled = true
				} else {
					lib[i].Enabled = enabled
				}
				break
			}
		}
		cfg.TeamRoles = roleSpecsToMeta(lib)
	})
	if a.store != nil {
		extras := teams.LoadRoleExtras(a.store.DataDir())
		if _, ok := extras[shipped.ID]; ok {
			delete(extras, shipped.ID)
			_ = teams.SaveRoleExtras(a.store.DataDir(), extras)
		}
	}
	if a.app != nil {
		a.emit("teams:changed")
	}
	return roleSpecToMeta(shipped), nil
}

func (a *App) teamRoleLibrary() []teams.RoleSpec {
	if a.store == nil {
		return teams.BuiltInRoles()
	}
	roles := a.teamRoleLibraryFrom(a.store.Get().TeamRoles)
	return teams.ApplyRoleExtras(roles, teams.LoadRoleExtras(a.store.DataDir()))
}

func (a *App) teamRoleLibraryFrom(stored []config.TeamRoleMeta) []teams.RoleSpec {
	specs := make([]teams.RoleSpec, 0, len(stored))
	for _, m := range stored {
		specs = append(specs, teams.RoleSpec{
			ID: m.ID, Name: m.Name, Label: m.Label, Description: m.Description,
			SystemPrompt: m.SystemPrompt, Writes: m.Writes, BuiltIn: m.BuiltIn, Enabled: m.Enabled,
		})
	}
	return teams.SeedRoles(specs)
}

func roleSpecToMeta(s teams.RoleSpec) config.TeamRoleMeta {
	return config.TeamRoleMeta{
		ID: s.ID, Name: s.Name, Label: s.Label, Description: s.Description,
		SystemPrompt: s.SystemPrompt, Writes: s.Writes, BuiltIn: s.BuiltIn, Enabled: s.Enabled,
	}
}

func roleSpecsToMeta(specs []teams.RoleSpec) []config.TeamRoleMeta {
	out := make([]config.TeamRoleMeta, 0, len(specs))
	for _, s := range specs {
		out = append(out, roleSpecToMeta(s))
	}
	return out
}

// rejectOpenGatesLocked rejects a team's open gates and returns their ids so
// the caller can release the tool calls waiting on them.
func (a *App) rejectOpenGatesLocked(cfg *config.AppConfig, teamID, note string) []string {
	var ids []string
	now := time.Now().UnixMilli()
	for i := range cfg.TeamGates {
		g := &cfg.TeamGates[i]
		if g.TeamID != teamID || g.Decision != "" {
			continue
		}
		g.Decision = teams.GateRejected
		g.Note = note
		g.DecidedAt = now
		ids = append(ids, g.ID)
		if g.SessionID != "" {
			for j := range cfg.TeamMembers {
				if cfg.TeamMembers[j].TeamID == teamID && cfg.TeamMembers[j].SessionID == g.SessionID && cfg.TeamMembers[j].State == "blocked" {
					cfg.TeamMembers[j].State = "active"
				}
			}
		}
	}
	return ids
}
