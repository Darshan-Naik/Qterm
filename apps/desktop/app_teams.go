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
type CreateTeamInput struct {
	Title        string            `json:"title"`
	Brief        string            `json:"brief,omitempty"`
	ProjectID    string            `json:"projectId"`
	ApprovalMode string            `json:"approvalMode,omitempty"`
	RoleIDs      []string          `json:"roleIds,omitempty"`
	Lead         TeamMemberInput   `json:"lead"`
	Members      []TeamMemberInput `json:"members"`
}

// TeamDTO is a team plus its members and open gate for the rail.
type TeamDTO struct {
	ID            string                  `json:"id"`
	Title         string                  `json:"title"`
	Brief         string                  `json:"brief,omitempty"`
	Plan          string                  `json:"plan,omitempty"`
	Summary       string                  `json:"summary,omitempty"`
	ProjectID     string                  `json:"projectId,omitempty"`
	LeadSessionID string                  `json:"leadSessionId,omitempty"`
	Status        string                  `json:"status"`
	ApprovalMode  string                  `json:"approvalMode,omitempty"`
	RoleIDs       []string                `json:"roleIds,omitempty"`
	Members       []config.TeamMemberMeta `json:"members"`
	OpenGate      *config.TeamGateMeta    `json:"openGate,omitempty"`
}

func (a *App) teamDTO(t config.TeamMeta, cfg config.AppConfig) TeamDTO {
	dto := TeamDTO{
		ID: t.ID, Title: t.Title, Brief: t.Brief, Plan: t.Plan, Summary: t.Summary,
		ProjectID: t.ProjectID, LeadSessionID: t.LeadSessionID, Status: t.Status,
		ApprovalMode: t.ApprovalMode, RoleIDs: append([]string(nil), t.RoleIDs...),
		Members: []config.TeamMemberMeta{},
	}
	if dto.ApprovalMode == "" {
		dto.ApprovalMode = teams.ApprovalAutonomous
	}
	for _, m := range cfg.TeamMembers {
		if m.TeamID == t.ID {
			dto.Members = append(dto.Members, m)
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

// CreateTeam opens a lead session and optional member sessions under one team.
func (a *App) CreateTeam(input CreateTeamInput) (TeamDTO, error) {
	title := strings.TrimSpace(input.Title)
	if title == "" {
		return TeamDTO{}, fmt.Errorf("a team needs a name")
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
	roleIDs := append([]string(nil), input.RoleIDs...)
	if len(roleIDs) == 0 {
		for _, r := range teams.EnabledRoles(library) {
			roleIDs = append(roleIDs, r.ID)
		}
	}

	leadAdapter := strings.TrimSpace(input.Lead.AdapterID)
	if leadAdapter == "" {
		leadAdapter = a.defaultAdapterID()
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
		Name:      leadName,
		AdapterID: leadAdapter,
		View:      sessionlaunch.ViewChat,
	}, false)
	if err != nil {
		return TeamDTO{}, err
	}
	members := []config.TeamMemberMeta{{
		TeamID: teamID, SessionID: lead.ID, Role: managed.LeadRoleName,
		RoleID: teams.LeadRoleID, Name: leadName, AdapterID: leadAdapter, State: "active",
	}}
	for _, seat := range input.Members {
		adapter := strings.TrimSpace(seat.AdapterID)
		if adapter == "" {
			adapter = a.defaultAdapterID()
		}
		roleKey := strings.TrimSpace(seat.RoleID)
		if roleKey == "" {
			roleKey = strings.TrimSpace(seat.Role)
		}
		roleName := "member"
		roleID := ""
		label := ""
		if spec, ok := teams.FindRole(library, roleKey); ok && spec.Name != teams.LeadRoleName {
			roleName = spec.Name
			roleID = spec.ID
			label = spec.Label
		} else if roleKey != "" && roleKey != "worker" && roleKey != managed.LeadRoleName {
			roleName = roleKey
		}
		name := strings.TrimSpace(seat.Name)
		if name == "" {
			if label != "" {
				name = title + " · " + strings.ToLower(label)
			} else {
				name = title + " · " + roleName
			}
		}
		if roleName == managed.LeadRoleName {
			continue
		}
		sess, err := a.createAgentSession(sessionlaunch.Spec{
			ProjectID: projectID,
			Name:      name,
			AdapterID: adapter,
			View:      sessionlaunch.ViewChat,
			ParentID:  lead.ID,
			CreatedBy: "team",
		})
		if err != nil {
			continue
		}
		members = append(members, config.TeamMemberMeta{
			TeamID: teamID, SessionID: sess.ID, Role: roleName, RoleID: roleID,
			Name: name, AdapterID: adapter, State: "active",
		})
	}
	team := config.TeamMeta{
		ID: teamID, Title: title, Brief: strings.TrimSpace(input.Brief),
		ProjectID: projectID, LeadSessionID: lead.ID,
		Status: teams.StatusActive, ApprovalMode: approval,
		RoleIDs: roleIDs, CreatedAt: time.Now(),
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Teams = append(cfg.Teams, team)
		cfg.TeamMembers = append(cfg.TeamMembers, members...)
	})
	// Warm the lead now that its role is on record.
	a.warmChat(lead.ID)
	if a.app != nil {
		a.emit("teams:changed")
		a.emit("sessions:changed")
	}
	return a.teamDTO(team, a.store.Get()), nil
}

// SetTeamMemberState updates a member's orchestration state.
// Transitioning a member to "dismissed" stops its live agent turn and closes
// its active chat connection while keeping its session and history readable
// (and read-only) until the team is deleted.
func (a *App) SetTeamMemberState(teamID, sessionID, state string) error {
	teamID = strings.TrimSpace(teamID)
	sessionID = strings.TrimSpace(sessionID)
	state = strings.TrimSpace(state)
	if teamID == "" || sessionID == "" || state == "" {
		return fmt.Errorf("team, session, and state required")
	}
	found := false
	isLead := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.TeamMembers {
			if cfg.TeamMembers[i].TeamID == teamID && cfg.TeamMembers[i].SessionID == sessionID {
				found = true
				if cfg.TeamMembers[i].Role == managed.LeadRoleName && state == "dismissed" {
					isLead = true
					return
				}
				cfg.TeamMembers[i].State = state
				return
			}
		}
	})
	if !found {
		return fmt.Errorf("member not found")
	}
	if isLead {
		return fmt.Errorf("the team lead cannot be dismissed")
	}
	if state == "dismissed" {
		a.dismissMemberSession(sessionID)
	}
	if a.app != nil {
		a.emit("teams:changed")
		if state == "dismissed" {
			a.emit("sessions:changed")
		}
	}
	return nil
}

// dismissMemberSession halts a released member's live agent while preserving
// its session metadata and chat timeline so the conversation stays readable.
func (a *App) dismissMemberSession(sessionID string) {
	if sessionID == "" {
		return
	}
	_ = a.interruptAgent(sessionID)
	a.closeACP(sessionID)
	if a.chat != nil {
		a.chat.SetWorking(sessionID, false)
	}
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
	var sessionIDs []string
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
		a.rejectOpenGatesLocked(cfg, teamID, "The team was paused.")
	})
	if !ok {
		return fmt.Errorf("team is not running")
	}
	for _, sid := range sessionIDs {
		_ = a.interruptAgent(sid)
	}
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
	gateID := strings.TrimSpace(input.GateID)
	decision := strings.TrimSpace(input.Decision)
	note := strings.TrimSpace(input.Note)
	if gateID == "" {
		return fmt.Errorf("gate required")
	}
	if decision != teams.GateApproved && decision != teams.GateRejected {
		return fmt.Errorf("decision must be approved or rejected")
	}
	var sessionID string
	var checkpoint string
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
			sessionID = g.SessionID
			checkpoint = g.Checkpoint
			teamID := g.TeamID
			for j := range cfg.Teams {
				if cfg.Teams[j].ID == teamID && cfg.Teams[j].Status == teams.StatusAwaitingApproval {
					cfg.Teams[j].Status = teams.StatusActive
					break
				}
			}
			if sessionID != "" {
				for j := range cfg.TeamMembers {
					if cfg.TeamMembers[j].TeamID == teamID && cfg.TeamMembers[j].SessionID == sessionID && cfg.TeamMembers[j].State == "blocked" {
						cfg.TeamMembers[j].State = "active"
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
	if sessionID != "" {
		msg := checkpoint + ": " + decision + "."
		if note != "" {
			msg += " " + note
		}
		_ = a.submitPrompt(sessionID, msg)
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
	if a.app != nil {
		a.emit("teams:changed")
		a.emit("sessions:changed")
	}
	return nil
}

// ListTeamRoles returns the seeded roles library.
func (a *App) ListTeamRoles() []config.TeamRoleMeta {
	specs := a.teamRoleLibrary()
	out := make([]config.TeamRoleMeta, 0, len(specs))
	for _, s := range specs {
		out = append(out, roleSpecToMeta(s))
	}
	return out
}

// SaveTeamRole updates or inserts one role (built-ins cannot be deleted).
func (a *App) SaveTeamRole(role config.TeamRoleMeta) (config.TeamRoleMeta, error) {
	id := strings.TrimSpace(role.ID)
	name := strings.TrimSpace(role.Name)
	label := strings.TrimSpace(role.Label)
	if name == "" {
		return config.TeamRoleMeta{}, fmt.Errorf("a role needs a name")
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
	if role.ID == teams.LeadRoleID || role.Name == teams.LeadRoleName {
		role.Enabled = true
		role.BuiltIn = true
		role.Name = teams.LeadRoleName
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		lib := a.teamRoleLibraryFrom(cfg.TeamRoles)
		found := false
		for i := range lib {
			if lib[i].ID == role.ID {
				prev := lib[i]
				lib[i] = teams.RoleSpec{
					ID: role.ID, Name: role.Name, Label: role.Label,
					Description: role.Description, SystemPrompt: role.SystemPrompt,
					Writes: role.Writes, BuiltIn: prev.BuiltIn || role.BuiltIn, Enabled: role.Enabled,
				}
				if lib[i].ID == teams.LeadRoleID {
					lib[i].Enabled = true
					lib[i].BuiltIn = true
					lib[i].Name = teams.LeadRoleName
				}
				found = true
				role = roleSpecToMeta(lib[i])
				break
			}
		}
		if !found {
			spec := teams.RoleSpec{
				ID: role.ID, Name: role.Name, Label: role.Label,
				Description: role.Description, SystemPrompt: role.SystemPrompt,
				Writes: role.Writes, BuiltIn: false, Enabled: role.Enabled,
			}
			lib = append(lib, spec)
			role = roleSpecToMeta(spec)
		}
		cfg.TeamRoles = roleSpecsToMeta(lib)
	})
	if a.app != nil {
		a.emit("teams:changed")
	}
	return role, nil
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
	if a.app != nil {
		a.emit("teams:changed")
	}
	return roleSpecToMeta(shipped), nil
}

func (a *App) teamRoleLibrary() []teams.RoleSpec {
	if a.store == nil {
		return teams.BuiltInRoles()
	}
	return a.teamRoleLibraryFrom(a.store.Get().TeamRoles)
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

func (a *App) rejectOpenGatesLocked(cfg *config.AppConfig, teamID, note string) {
	now := time.Now().UnixMilli()
	for i := range cfg.TeamGates {
		g := &cfg.TeamGates[i]
		if g.TeamID != teamID || g.Decision != "" {
			continue
		}
		g.Decision = teams.GateRejected
		g.Note = note
		g.DecidedAt = now
		if g.SessionID != "" {
			for j := range cfg.TeamMembers {
				if cfg.TeamMembers[j].TeamID == teamID && cfg.TeamMembers[j].SessionID == g.SessionID && cfg.TeamMembers[j].State == "blocked" {
					cfg.TeamMembers[j].State = "active"
				}
			}
		}
	}
}
