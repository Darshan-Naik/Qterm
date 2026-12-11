package main

import (
	"fmt"
	"strings"
	"time"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/managed"
	"qterm/internal/project"
	ptymgr "qterm/internal/pty"
	"qterm/internal/sessionhandoff"
	"qterm/internal/sessionlaunch"
	"github.com/google/uuid"
)

func (a *App) harnessState() managed.State {
	if a.store == nil {
		return managed.State{}
	}
	cfg := a.store.Get()
	st := managed.State{
		Bots:        make([]managed.Bot, 0, len(cfg.Bots)),
		BotJobs:     make([]managed.BotJob, 0, len(cfg.BotJobs)),
		Teams:       make([]managed.Team, 0, len(cfg.Teams)),
		TeamMembers: make([]managed.TeamMember, 0, len(cfg.TeamMembers)),
	}
	for _, b := range cfg.Bots {
		st.Bots = append(st.Bots, managed.Bot{ID: b.ID, Name: b.Name, SessionID: b.SessionID})
	}
	for _, j := range cfg.BotJobs {
		if j.SessionID == "" {
			continue
		}
		st.BotJobs = append(st.BotJobs, managed.BotJob{BotID: j.BotID, SessionID: j.SessionID})
	}
	for _, t := range cfg.Teams {
		st.Teams = append(st.Teams, managed.Team{ID: t.ID, Title: t.Title, LeadSessionID: t.LeadSessionID})
	}
	for _, m := range cfg.TeamMembers {
		st.TeamMembers = append(st.TeamMembers, managed.TeamMember{
			TeamID: m.TeamID, SessionID: m.SessionID, Role: m.Role, State: m.State,
		})
	}
	return st
}

// SessionManager returns who manages a session, or nil.
func (a *App) SessionManager(sessionID string) *managed.Manager {
	return managed.Of(a.harnessState(), sessionID)
}

// SessionViewLocked reports whether the session must stay in chat view.
func (a *App) SessionViewLocked(sessionID string) bool {
	return managed.ViewLocked(a.harnessState(), sessionID)
}

func (a *App) userMayType(sessionID string) bool {
	st := a.harnessState()
	if !managed.IsManaged(st, sessionID) {
		return true
	}
	if a.status != nil && a.status.AwaitingInput(sessionID) {
		return true
	}
	return false
}

func (a *App) guardUserInput(sessionID string) error {
	if a.userMayType(sessionID) {
		return nil
	}
	return fmt.Errorf("%s", managed.Refusal)
}

func (a *App) guardUserLifecycle(sessionID string) error {
	st := a.harnessState()
	if managed.IsManaged(st, sessionID) || managed.IsBotSession(st, sessionID) {
		return fmt.Errorf("%s", managed.Refusal)
	}
	return nil
}

func (a *App) startHarness() {
	a.status = control.NewStatus(func(id string) bool {
		if a.pty == nil {
			return false
		}
		_, ok := a.pty.Get(id)
		return ok
	})
	a.handoffs = control.NewHandoffStore(a.store.DataDir())
	a.follows = control.NewFollowRegistry()
	a.chat = chat.NewManager(
		func(ev chat.Event) {
			if a.app == nil || a.shuttingDown {
				return
			}
			a.emit("chat:event", ev)
		},
		a.deliverChatPrompt,
	)
	a.control = control.NewServer(a.store.DataDir(), &controlHost{app: a})
	if err := a.control.Start(); err != nil {
		println("control server:", err.Error())
		return
	}
	if a.pty != nil {
		a.pty.SetExtraEnv(map[string]string{
			control.EnvSocket: a.control.Path(),
		})
	}
}

func (a *App) stopHarness() {
	if a.control != nil {
		a.control.Stop()
	}
}

func (a *App) deliverChatPrompt(sessionID, prompt string) error {
	st := a.harnessState()
	// User composer path: refuse read-only managed workers.
	if managed.IsReadOnly(st, sessionID) && !a.userMayType(sessionID) {
		return fmt.Errorf("%s", managed.Refusal)
	}
	return a.submitPrompt(sessionID, prompt)
}

func (a *App) submitPrompt(sessionID, prompt string) error {
	prompt = strings.TrimSpace(prompt)
	if sessionID == "" || prompt == "" {
		return fmt.Errorf("need a session and a prompt")
	}
	if a.pty == nil {
		return fmt.Errorf("no terminal")
	}
	if _, ok := a.pty.Get(sessionID); !ok {
		return fmt.Errorf("session not found")
	}
	data := prompt
	if !strings.HasSuffix(data, "\r") && !strings.HasSuffix(data, "\n") {
		data += "\r"
	}
	return a.WriteSessionInternal(sessionID, data)
}

// WriteSessionInternal writes to a PTY without user managed locks (control / owner path).
func (a *App) WriteSessionInternal(id, data string) error {
	if a.pty == nil {
		return fmt.Errorf("no terminal")
	}
	return a.pty.Write(id, []byte(data))
}

func (a *App) sessionMeta(id string) (config.SessionMeta, bool) {
	if a.store == nil || id == "" {
		return config.SessionMeta{}, false
	}
	for _, s := range a.store.Get().Sessions {
		if s.ID == id {
			return s, true
		}
	}
	return config.SessionMeta{}, false
}

// CreateAgentSession creates an agent session (cli or chat view).
func (a *App) CreateAgentSession(projectID, name, adapterID, view string) (SessionDTO, error) {
	spec := sessionlaunch.Spec{
		ProjectID: projectID,
		Name:      name,
		AdapterID: adapterID,
		View:      sessionlaunch.NormalizeView(view),
	}
	if view == "" && a.store != nil {
		spec.View = sessionlaunch.NormalizeView(a.store.Get().DefaultSessionView)
	}
	return a.createAgentSession(spec)
}

func (a *App) createAgentSession(spec sessionlaunch.Spec) (SessionDTO, error) {
	projectID := spec.ProjectID
	cwd := spec.Cwd
	if cwd == "" && projectID != "" && projectID != project.HomeID {
		if p, ok := a.projects.Get(projectID); ok {
			cwd = p.Path
		}
	}
	adapterID := strings.TrimSpace(spec.AdapterID)
	name := strings.TrimSpace(spec.Name)
	if name == "" {
		n := 0
		if a.store != nil {
			for _, s := range a.store.Get().Sessions {
				if s.ProjectID == projectID && s.AdapterID == adapterID {
					n++
				}
			}
		}
		name = sessionlaunch.DefaultName(adapterID, n)
	}
	view := sessionlaunch.NormalizeView(spec.View)
	sess, err := a.pty.Create(ptymgr.CreateOpts{
		Name: name, ProjectID: projectID, Cwd: cwd,
	})
	if err != nil {
		return SessionDTO{}, err
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		meta := config.SessionMeta{
			ID: sess.ID, Name: sess.Name, ProjectID: sess.ProjectID, Cwd: sess.Cwd,
			Pinned: sess.Pinned, CreatedAt: sess.CreatedAt,
			Kind: sessionlaunch.KindAgent, View: view, AdapterID: adapterID,
			ParentSessionID: spec.ParentID, CreatedBy: spec.CreatedBy,
			BotID: spec.BotID, ExtraArgs: spec.ExtraArgs,
			AgentCLI: adapterID,
		}
		cfg.Sessions = append(cfg.Sessions, meta)
	})
	if a.app != nil {
		a.emit("sessions:changed")
	}
	a.enqueueConnectNudgeChecks(sess.ID)
	return a.sessionDTO(sess), nil
}

// SetSessionView switches cli/chat when not view-locked.
func (a *App) SetSessionView(sessionID, view string) error {
	sessionID = strings.TrimSpace(sessionID)
	view = sessionlaunch.NormalizeView(view)
	if sessionID == "" {
		return fmt.Errorf("session not found")
	}
	if a.SessionViewLocked(sessionID) && view != sessionlaunch.ViewChat {
		return fmt.Errorf("%s", managed.Refusal)
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return fmt.Errorf("session not found")
	}
	if meta.View == view {
		return nil
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == sessionID {
				cfg.Sessions[i].View = view
				if cfg.Sessions[i].Kind == "" {
					cfg.Sessions[i].Kind = sessionlaunch.KindAgent
				}
				return
			}
		}
	})
	if a.app != nil {
		a.emit("sessions:changed")
	}
	return nil
}

// --- Chat Wails bindings ---

func (a *App) GetChatState(sessionID string) chat.State {
	if a.chat == nil {
		return chat.State{SessionID: sessionID, Items: []chat.Item{}}
	}
	return a.chat.Snapshot(sessionID)
}

func (a *App) ChatSend(sessionID, prompt string) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	return a.chat.Send(sessionID, prompt)
}

func (a *App) ChatInterrupt(sessionID string) error {
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	// Escape — same as the user pressing Esc in a CLI.
	if err := a.WriteSessionInternal(sessionID, "\x1b"); err != nil {
		return err
	}
	if a.chat != nil {
		a.chat.MarkInterrupted(sessionID)
	}
	return nil
}

// ChatRetry resends the last user prompt.
func (a *App) ChatRetry(sessionID string) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	return a.chat.Retry(sessionID)
}

// ChatSetPermissionMode updates chat permission mode and nudges the agent CLI.
func (a *App) ChatSetPermissionMode(sessionID, mode string) (chat.State, error) {
	if a.chat == nil {
		return chat.State{SessionID: sessionID}, fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return a.chat.Snapshot(sessionID), err
	}
	st := a.chat.SetPermissionMode(sessionID, mode)
	_ = a.deliverChatControl(sessionID, permissionModeSlash(st.PermissionMode))
	return st, nil
}

// ChatSetModel updates the chat model and nudges the agent CLI.
func (a *App) ChatSetModel(sessionID, model string) (chat.State, error) {
	if a.chat == nil {
		return chat.State{SessionID: sessionID}, fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return a.chat.Snapshot(sessionID), err
	}
	st := a.chat.SetModel(sessionID, model)
	if model = strings.TrimSpace(model); model != "" {
		_ = a.deliverChatControl(sessionID, "/model "+model)
	}
	return st, nil
}

// ChatRespondPermission answers a pending permission card in chat.
func (a *App) ChatRespondPermission(sessionID, itemID string, approved bool) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	if err := a.chat.RespondPermission(sessionID, itemID, approved); err != nil {
		return err
	}
	if approved {
		return a.WriteSessionInternal(sessionID, "y\r")
	}
	return a.WriteSessionInternal(sessionID, "n\r")
}

// ChatPermissionModes returns picker options for the chat toolbar.
func (a *App) ChatPermissionModes() []chat.PermissionModeOption {
	return chat.DefaultPermissionModes()
}

// ChatModels returns picker options for the chat toolbar.
func (a *App) ChatModels() []chat.ModelOption {
	return chat.DefaultModels()
}

// deliverChatControl writes a slash/control command without adding a user bubble.
func (a *App) deliverChatControl(sessionID, prompt string) error {
	prompt = strings.TrimSpace(prompt)
	if prompt == "" {
		return nil
	}
	return a.submitPrompt(sessionID, prompt)
}

func permissionModeSlash(mode string) string {
	switch chat.NormalizePermissionMode(mode) {
	case chat.ModeAcceptEdits:
		return "/permissions acceptEdits"
	case chat.ModePlan:
		return "/permissions plan"
	case chat.ModeAuto:
		return "/permissions dontAsk"
	case chat.ModeFullAccess:
		return "/permissions bypassPermissions"
	default:
		return "/permissions default"
	}
}

// ConversationBrief builds a hand-off markdown from the chat timeline.
func (a *App) ConversationBrief(sessionID string) string {
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return ""
	}
	from := meta.AdapterID
	if from == "" {
		from = meta.AgentCLI
	}
	if from == "" {
		from = "agent"
	}
	var items []sessionhandoff.Item
	if a.chat != nil {
		for _, it := range a.chat.ItemsForHandoff(sessionID) {
			items = append(items, sessionhandoff.Item{
				Kind: it.Kind, Text: it.Text, Name: it.Name, Summary: it.Summary,
				Status: it.Status, ImageCount: it.ImageCount, Answers: it.Answers,
			})
		}
	}
	return sessionhandoff.Brief(meta.Name, meta.Cwd, from, items)
}

// --- Bots ---

func (a *App) ListBots() []config.BotMeta {
	if a.store == nil {
		return []config.BotMeta{}
	}
	out := a.store.Get().Bots
	if out == nil {
		return []config.BotMeta{}
	}
	return out
}

func (a *App) ListBotJobs() []config.BotJobMeta {
	if a.store == nil {
		return []config.BotJobMeta{}
	}
	out := a.store.Get().BotJobs
	if out == nil {
		return []config.BotJobMeta{}
	}
	return out
}

// CreateBot registers a bot and opens its chat session in Home.
func (a *App) CreateBot(input bots.Input) (config.BotMeta, error) {
	name := strings.TrimSpace(input.Name)
	if name == "" {
		return config.BotMeta{}, fmt.Errorf("a bot needs a name")
	}
	adapter := strings.TrimSpace(input.AdapterID)
	if adapter == "" {
		adapter = a.defaultAdapterID()
	}
	color := strings.TrimSpace(input.Color)
	if color == "" {
		color = "#5B8DEF"
	}
	id := uuid.NewString()
	if len(id) > 8 {
		id = id[:8]
	}
	sess, err := a.createAgentSession(sessionlaunch.Spec{
		ProjectID: project.HomeID,
		Name:      name,
		AdapterID: adapter,
		View:      sessionlaunch.ViewChat,
		BotID:     id,
	})
	if err != nil {
		return config.BotMeta{}, err
	}
	bot := config.BotMeta{
		ID: id, Name: name, Purpose: strings.TrimSpace(input.Purpose),
		Soul: strings.TrimSpace(input.Soul), AdapterID: adapter,
		Icon: strings.TrimSpace(input.Icon), Color: color,
		SessionID: sess.ID, ShowBubble: input.ShowBubble, CreatedAt: time.Now(),
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Bots = append(cfg.Bots, bot)
	})
	if a.app != nil {
		a.emit("bots:changed")
	}
	return bot, nil
}

// DeleteBot removes a bot and closes its session / live jobs.
func (a *App) DeleteBot(botID string) error {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return fmt.Errorf("bot not found")
	}
	var sessionID string
	var jobSessions []string
	_ = a.store.Update(func(cfg *config.AppConfig) {
		kept := cfg.Bots[:0]
		for _, b := range cfg.Bots {
			if b.ID == botID {
				sessionID = b.SessionID
				continue
			}
			kept = append(kept, b)
		}
		cfg.Bots = kept
		jobs := cfg.BotJobs[:0]
		for _, j := range cfg.BotJobs {
			if j.BotID == botID {
				if j.SessionID != "" {
					jobSessions = append(jobSessions, j.SessionID)
				}
				continue
			}
			jobs = append(jobs, j)
		}
		cfg.BotJobs = jobs
	})
	for _, sid := range jobSessions {
		_ = a.pty.Kill(sid)
		a.removeSessionMeta(sid)
	}
	if sessionID != "" {
		_ = a.pty.Kill(sessionID)
		a.removeSessionMeta(sessionID)
	}
	if a.app != nil {
		a.emit("bots:changed")
		a.emit("sessions:changed")
	}
	return nil
}

// AttachBotJob records a worker session as managed by a bot (control / bot tools).
func (a *App) AttachBotJob(botID, title, brief, projectID, sessionID string) (config.BotJobMeta, error) {
	botID = strings.TrimSpace(botID)
	sessionID = strings.TrimSpace(sessionID)
	if botID == "" || sessionID == "" {
		return config.BotJobMeta{}, fmt.Errorf("bot and session required")
	}
	found := false
	for _, b := range a.ListBots() {
		if b.ID == botID {
			found = true
			break
		}
	}
	if !found {
		return config.BotJobMeta{}, fmt.Errorf("bot not found")
	}
	id := uuid.NewString()
	if len(id) > 8 {
		id = id[:8]
	}
	job := config.BotJobMeta{
		ID: id, BotID: botID, Title: strings.TrimSpace(title), Brief: strings.TrimSpace(brief),
		ProjectID: projectID, SessionID: sessionID, Status: bots.JobRunning, CreatedAt: time.Now(),
		StartedAt: time.Now().UnixMilli(),
	}
	if job.Title == "" {
		job.Title = "Job"
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.BotJobs = append(cfg.BotJobs, job)
	})
	if a.app != nil {
		a.emit("bots:changed")
	}
	return job, nil
}

func (a *App) defaultAdapterID() string {
	if a.store == nil {
		return "agent"
	}
	id := strings.TrimSpace(a.store.Get().DefaultAdapterID)
	if id != "" {
		return id
	}
	return "agent"
}

// DefaultAdapterID returns the preferred agent id for new bots and teams.
func (a *App) DefaultAdapterID() string {
	return a.defaultAdapterID()
}

// SaveDefaultAdapterID stores the preferred agent id (empty clears).
func (a *App) SaveDefaultAdapterID(id string) error {
	if a.store == nil {
		return fmt.Errorf("not ready")
	}
	id = strings.TrimSpace(id)
	return a.store.Update(func(cfg *config.AppConfig) {
		cfg.DefaultAdapterID = id
	})
}

// TeamMemberInput is one seat when creating a team.
type TeamMemberInput struct {
	Role      string `json:"role"`
	Name      string `json:"name"`
	AdapterID string `json:"adapterId"`
}

// CreateTeamInput creates a lead + optional members, each on a chosen agent.
type CreateTeamInput struct {
	Title     string            `json:"title"`
	ProjectID string            `json:"projectId"`
	Lead      TeamMemberInput   `json:"lead"`
	Members   []TeamMemberInput `json:"members"`
}

// TeamDTO is a team plus its members for the sidebar.
type TeamDTO struct {
	ID            string                `json:"id"`
	Title         string                `json:"title"`
	ProjectID     string                `json:"projectId,omitempty"`
	LeadSessionID string                `json:"leadSessionId,omitempty"`
	Status        string                `json:"status"`
	Members       []config.TeamMemberMeta `json:"members"`
}

// ListTeams returns teams with nested members for the rail.
func (a *App) ListTeams() []TeamDTO {
	if a.store == nil {
		return []TeamDTO{}
	}
	cfg := a.store.Get()
	out := make([]TeamDTO, 0, len(cfg.Teams))
	for _, t := range cfg.Teams {
		dto := TeamDTO{
			ID: t.ID, Title: t.Title, ProjectID: t.ProjectID,
			LeadSessionID: t.LeadSessionID, Status: t.Status,
			Members: []config.TeamMemberMeta{},
		}
		for _, m := range cfg.TeamMembers {
			if m.TeamID == t.ID {
				dto.Members = append(dto.Members, m)
			}
		}
		out = append(out, dto)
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
	lead, err := a.createAgentSession(sessionlaunch.Spec{
		ProjectID: projectID,
		Name:      leadName,
		AdapterID: leadAdapter,
		View:      sessionlaunch.ViewChat,
	})
	if err != nil {
		return TeamDTO{}, err
	}
	members := []config.TeamMemberMeta{{
		TeamID: teamID, SessionID: lead.ID, Role: managed.LeadRoleName,
		Name: leadName, AdapterID: leadAdapter, State: "active",
	}}
	for _, seat := range input.Members {
		adapter := strings.TrimSpace(seat.AdapterID)
		if adapter == "" {
			adapter = a.defaultAdapterID()
		}
		name := strings.TrimSpace(seat.Name)
		if name == "" {
			name = title + " · member"
		}
		role := strings.TrimSpace(seat.Role)
		if role == "" || role == "worker" {
			role = "member"
		}
		if role == managed.LeadRoleName {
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
			TeamID: teamID, SessionID: sess.ID, Role: role,
			Name: name, AdapterID: adapter, State: "active",
		})
	}
	team := config.TeamMeta{
		ID: teamID, Title: title, ProjectID: projectID,
		LeadSessionID: lead.ID, Status: "active", CreatedAt: time.Now(),
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Teams = append(cfg.Teams, team)
		cfg.TeamMembers = append(cfg.TeamMembers, members...)
	})
	if a.app != nil {
		a.emit("teams:changed")
		a.emit("sessions:changed")
	}
	return TeamDTO{
		ID: team.ID, Title: team.Title, ProjectID: team.ProjectID,
		LeadSessionID: team.LeadSessionID, Status: team.Status, Members: members,
	}, nil
}

// SetTeamMemberState updates a member's orchestration state.
func (a *App) SetTeamMemberState(teamID, sessionID, state string) error {
	teamID = strings.TrimSpace(teamID)
	sessionID = strings.TrimSpace(sessionID)
	state = strings.TrimSpace(state)
	if teamID == "" || sessionID == "" || state == "" {
		return fmt.Errorf("team, session, and state required")
	}
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.TeamMembers {
			if cfg.TeamMembers[i].TeamID == teamID && cfg.TeamMembers[i].SessionID == sessionID {
				cfg.TeamMembers[i].State = state
				found = true
				return
			}
		}
	})
	if !found {
		return fmt.Errorf("member not found")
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
	})
	for _, sid := range sessionIDs {
		if a.pty != nil {
			_ = a.pty.Kill(sid)
		}
		a.removeSessionMeta(sid)
	}
	if a.app != nil {
		a.emit("teams:changed")
		a.emit("sessions:changed")
	}
	return nil
}

// observeHarnessIntent feeds hook intents into status + chat streaming cards.
func (a *App) observeHarnessIntent(intentType, sessionID string, payload map[string]any) {
	if sessionID == "" {
		return
	}
	state, _ := payload["state"].(string)
	if a.status != nil && intentType == "animate" {
		switch state {
		case "thinking", "tool_use", "editing", "running", "searching", "connecting", "background":
			a.status.Observe(sessionID, "start", state)
		case "action_required":
			a.status.Observe(sessionID, "needs_input", state)
		case "none", "task_complete", "idle":
			a.status.Observe(sessionID, "stop", state)
		}
	}
	if a.chat != nil {
		a.chat.ObserveAgent(sessionID, intentType, payload)
	}
}
