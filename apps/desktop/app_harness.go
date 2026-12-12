package main

import (
	"fmt"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/instructions"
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
	prompt = a.withStandingInstructions(sessionID, prompt)
	if a.adapterSupportsChat(sessionID) {
		return a.deliverViaACP(sessionID, prompt)
	}
	return a.submitPrompt(sessionID, prompt)
}

// withStandingInstructions prepends settings instructions once per chat session.
func (a *App) withStandingInstructions(sessionID, prompt string) string {
	if sessionID == "" {
		return prompt
	}
	if _, seen := a.instrOnce.LoadOrStore(sessionID, struct{}{}); seen {
		return prompt
	}
	meta, ok := a.sessionMeta(sessionID)
	adapterID := ""
	if ok {
		adapterID = strings.TrimSpace(meta.AdapterID)
		if adapterID == "" {
			adapterID = strings.TrimSpace(meta.AgentCLI)
		}
	}
	text := a.ResolveAgentInstructions(adapterID)
	if text == "" {
		return prompt
	}
	return instructions.WrapPrompt(text, prompt)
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
	// Terminal view: type the adapter's launch command when it has one.
	if view != sessionlaunch.ViewChat && adapterID != "" {
		if cmd, err := agentcli.LaunchCommand(adapterID, agentcli.LaunchOptions{
			SessionID: sess.ID, Cwd: cwd, ExtraArgs: spec.ExtraArgs,
		}); err == nil && strings.TrimSpace(cmd) != "" {
			go func(id, command string) {
				time.Sleep(120 * time.Millisecond)
				_ = a.WriteSessionInternal(id, command+"\r")
			}(sess.ID, cmd)
		}
	}
	// Chat view with ACP: warm the headless connection in the background.
	if view == sessionlaunch.ViewChat {
		go func(id string) {
			if a.adapterSupportsChat(id) {
				_, _ = a.ensureACP(id)
			}
		}(sess.ID)
	}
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
	if view == sessionlaunch.ViewChat && a.adapterSupportsChat(sessionID) {
		go func(id string) { _, _ = a.ensureACP(id) }(sessionID)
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
	if conn, ok := a.acpConn(sessionID); ok {
		return conn.Interrupt()
	}
	if a.adapterSupportsChat(sessionID) {
		conn, err := a.ensureACP(sessionID)
		if err != nil {
			return err
		}
		return conn.Interrupt()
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

// ChatSetPermissionMode updates chat permission mode and nudges the agent CLI or ACP connection.
func (a *App) ChatSetPermissionMode(sessionID, mode string) (chat.State, error) {
	if a.chat == nil {
		return chat.State{SessionID: sessionID}, fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return a.chat.Snapshot(sessionID), err
	}
	st := a.chat.SetPermissionMode(sessionID, mode)
	if conn, ok := a.acpConn(sessionID); ok {
		if err := conn.SetPermissionMode(st.PermissionMode); err != nil {
			return st, err
		}
		return st, nil
	}
	if meta, ok := a.sessionMeta(sessionID); ok && meta.View == sessionlaunch.ViewChat && a.adapterSupportsChat(sessionID) {
		return st, nil
	}
	_ = a.deliverChatControl(sessionID, permissionModeSlash(st.PermissionMode))
	return st, nil
}

// ChatSetModel updates the chat model and nudges the agent CLI or ACP connection.
func (a *App) ChatSetModel(sessionID, model string) (chat.State, error) {
	if a.chat == nil {
		return chat.State{SessionID: sessionID}, fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return a.chat.Snapshot(sessionID), err
	}
	st := a.chat.SetModel(sessionID, model)
	model = strings.TrimSpace(model)
	if conn, ok := a.acpConn(sessionID); ok {
		if model != "" {
			if err := conn.SetModel(model); err != nil {
				return st, err
			}
		}
		return st, nil
	}
	if meta, ok := a.sessionMeta(sessionID); ok && meta.View == sessionlaunch.ViewChat && a.adapterSupportsChat(sessionID) {
		return st, nil
	}
	if model != "" {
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

// ChatModels returns picker options for the default agent (kept for compatibility;
// prefer ChatSessionModels for per-session provider and model lists).
func (a *App) ChatModels() []chat.ModelOption {
	adapterID := a.defaultAdapterID()
	var list []chat.ModelInfo
	if a.chatCatalog != nil {
		list = a.chatCatalog.KnownModels(adapterID)
	} else {
		list = chat.DefaultModelsForAdapter(adapterID)
	}
	if len(list) == 0 {
		return chat.DefaultModels()
	}
	out := make([]chat.ModelOption, 0, len(list))
	for _, m := range list {
		out = append(out, chat.ModelOption{ID: m.ID, Label: m.Label})
	}
	return out
}

// ChatRewind drops the last user turn from the chat timeline.
func (a *App) ChatRewind(sessionID string) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	return a.chat.Rewind(sessionID)
}

// ChatRespondRecovery runs a recovery card action (retry / continue / rewind / dismiss).
func (a *App) ChatRespondRecovery(sessionID, itemID, action string) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	return a.chat.RespondRecovery(sessionID, itemID, action)
}

// ChatRunShell types a shell command into the session PTY (runnable chat card).
func (a *App) ChatRunShell(sessionID, command string) error {
	command = strings.TrimSpace(command)
	if command == "" {
		return fmt.Errorf("Need a command to run.")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	shellID := ""
	if a.chat != nil {
		shellID = a.chat.UpsertShellCard(sessionID, "", command, "shell", "running")
	}
	if err := a.WriteSession(sessionID, command+"\r"); err != nil {
		if a.chat != nil {
			a.chat.UpsertShellCard(sessionID, shellID, command, "shell", "error")
		}
		return err
	}
	if a.chat != nil {
		a.chat.UpsertShellCard(sessionID, shellID, command, "shell", "done")
	}
	return nil
}

// GetChatSideState returns the side (lookup) chat timeline.
func (a *App) GetChatSideState(sessionID string) chat.State {
	if a.chat == nil {
		return chat.State{SessionID: sessionID, Items: []chat.Item{}}
	}
	return a.chat.SideSnapshot(sessionID)
}

// ChatSideSend sends a lookup-only prompt on the side chat timeline.
func (a *App) ChatSideSend(sessionID, prompt string) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	return a.chat.SideSend(sessionID, prompt)
}

// ChatProposeSideChange creates an ask-before-change form on the main timeline.
func (a *App) ChatProposeSideChange(sessionID, summary, prompt string) (chat.Item, error) {
	if a.chat == nil {
		return chat.Item{}, fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return chat.Item{}, err
	}
	return a.chat.ProposeSideChange(sessionID, summary, prompt)
}

// ChatRespondForm answers an ask-before-change form card.
func (a *App) ChatRespondForm(sessionID, itemID string, approved bool) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	return a.chat.RespondForm(sessionID, itemID, approved)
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
	if len(items) == 0 && a.scrollback != nil {
		if raw, _ := a.scrollback.Snapshot(sessionID); len(raw) > 0 {
			const tailLimit = 8000
			if len(raw) > tailLimit {
				raw = raw[len(raw)-tailLimit:]
			}
			plain := strings.TrimSpace(stripANSICodes(string(raw)))
			if plain != "" {
				items = append(items, sessionhandoff.Item{
					Kind: "assistant",
					Text: plain,
				})
			}
		}
	}
	return sessionhandoff.Brief(meta.Name, meta.Cwd, from, items)
}

func stripANSICodes(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for i := 0; i < len(s); i++ {
		if s[i] == 0x1b && i+1 < len(s) {
			switch s[i+1] {
			case '[':
				i += 2
				for i < len(s) && (s[i] < 0x40 || s[i] > 0x7e) {
					i++
				}
				continue
			case ']':
				i += 2
				for i < len(s) && s[i] != 0x07 {
					if s[i] == 0x1b && i+1 < len(s) && s[i+1] == '\\' {
						i++
						break
					}
					i++
				}
				continue
			}
		}
		if s[i] == '\r' {
			continue
		}
		b.WriteByte(s[i])
	}
	return b.String()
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
	showBubble := true
	if input.ShowBubble != nil {
		showBubble = *input.ShowBubble
	}
	bot := config.BotMeta{
		ID: id, Name: name, Purpose: strings.TrimSpace(input.Purpose),
		Soul: strings.TrimSpace(input.Soul), AdapterID: adapter,
		Icon: strings.TrimSpace(input.Icon), Color: color,
		SessionID: sess.ID, ShowBubble: &showBubble, CreatedAt: time.Now(),
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Bots = append(cfg.Bots, bot)
	})
	if a.app != nil {
		a.emit("bots:changed")
		if showBubble {
			_ = a.ShowBotBubble(bot.ID)
		}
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
	a.hideOverlaysForBot(botID)
	if a.app != nil {
		a.emit("bots:changed")
		a.emit("sessions:changed")
		a.emit("bot-overlay:changed", botID)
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

// Team APIs live in app_teams.go.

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
