package main

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/chatimage"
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
			a.forwardChatEventToAppext(ev)
		},
		a.deliverChatPrompt,
	)
	a.chat.SetProviderCheck(a.chatRouted)
	a.chat.SetInitialChoices(a.initialChatChoices)
	a.chat.SetTurnObserver(a.onChatTurn)
	a.chat.SetServerCallObserver(a.diagnoseServerCall)
	// Full-size copies of images sent in chats, for opening them larger.
	chatimage.Init(a.store.DataDir())
	a.control = control.NewServer(a.store.DataDir(), &controlHost{app: a})
	if err := a.control.Start(); err != nil {
		println("control server:", err.Error())
		return
	}
	// Publish the live socket path to this process's environment as well as
	// PTYs so headless chat providers and installed CLI plugins always reach
	// this running app instance.
	_ = os.Setenv(control.EnvSocket, a.control.Path())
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

// withStandingInstructions prepends settings instructions once per session
// whose prompts are typed into the PTY (chat connections get them at start).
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
	return a.CreateAgentSessionInDir(projectID, name, adapterID, view, "")
}

// CreateAgentSessionInDir creates an agent session rooted in an explicit working
// directory (such as a linked git worktree) instead of the project's main checkout.
func (a *App) CreateAgentSessionInDir(projectID, name, adapterID, view, cwd string) (SessionDTO, error) {
	spec := sessionlaunch.Spec{
		ProjectID: projectID,
		Name:      name,
		Cwd:       strings.TrimSpace(cwd),
		AdapterID: adapterID,
		View:      sessionlaunch.NormalizeView(view),
	}
	if strings.TrimSpace(view) == "" {
		spec.View = a.defaultSessionView()
	}
	if strings.TrimSpace(spec.AdapterID) == "" {
		spec.AdapterID = a.defaultAdapterID()
	}
	return a.createAgentSession(spec)
}

// defaultSessionView is chat unless the user chose the terminal.
func (a *App) defaultSessionView() string {
	if a.store != nil && strings.EqualFold(strings.TrimSpace(a.store.Get().DefaultSessionView), sessionlaunch.ViewCLI) {
		return sessionlaunch.ViewCLI
	}
	return sessionlaunch.ViewChat
}

// createAgentSession creates a session and, for an ordinary chat session,
// warms its chat connection. Sessions a bot or team owns are warmed by the
// caller once their records exist, so their standing instructions are known.
func (a *App) createAgentSession(spec sessionlaunch.Spec) (SessionDTO, error) {
	warm := spec.BotID == "" && spec.CreatedBy != "bot" && spec.CreatedBy != "team"
	return a.createAgentSessionWarm(spec, warm)
}

func (a *App) createAgentSessionWarm(spec sessionlaunch.Spec, warm bool) (SessionDTO, error) {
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
			AgentCLI: adapterID, AgentSessionID: spec.ResumeID,
			EarlierConversations: spec.Earlier,
			ExtensionID: spec.ExtensionID, Background: spec.Background,
		}
		cfg.Sessions = append(cfg.Sessions, meta)
	})
	if a.app != nil {
		a.emit("sessions:changed")
	}
	a.enqueueConnectNudgeChecks(sess.ID)
	// Terminal view: type the adapter's launch command when it has one.
	if view != sessionlaunch.ViewChat && adapterID != "" {
		if spec.ResumeID != "" {
			a.bindAgentSession(spec.ResumeID, sess.ID)
		}
		if cmd, err := agentcli.LaunchCommand(adapterID, agentcli.LaunchOptions{
			SessionID: sess.ID, Cwd: cwd, ResumeID: spec.ResumeID, ExtraArgs: spec.ExtraArgs,
		}); err == nil && strings.TrimSpace(cmd) != "" {
			cmd = a.guardMissingCLI(adapterID, cmd)
			go func(id, command string) {
				time.Sleep(120 * time.Millisecond)
				_ = a.WriteSessionInternal(id, command+"\r")
			}(sess.ID, cmd)
		}
	}
	if view == sessionlaunch.ViewChat && warm {
		a.warmChat(sess.ID)
	}
	return a.sessionDTO(sess), nil
}

// warmChat starts a chat session's connection in the background.
func (a *App) warmChat(sessionID string) {
	go func(id string) {
		if a.chatRouted(id) {
			_, _ = a.ensureACP(id)
		}
	}(sessionID)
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
	if sessionlaunch.NormalizeView(meta.View) == view {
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
	if !a.adapterSupportsChat(sessionID) {
		return nil
	}
	if view == sessionlaunch.ViewChat {
		// Stop the CLI in the terminal, then continue its conversation in chat.
		go func(id string) {
			a.stopCLIInPTY(id)
			a.reloadChatHistory(id)
			_, _ = a.ensureACP(id)
		}(sessionID)
		return nil
	}
	// Chat to terminal: the CLI continues the same conversation in the PTY.
	a.closeSideChat(sessionID)
	a.closeACP(sessionID)
	if a.chat != nil {
		a.chat.SetWorking(sessionID, false)
	}
	a.launchCLIInPTY(sessionID)
	return nil
}

// --- Chat Wails bindings ---

// GetChatState returns the session's chat, with its earlier conversation
// loaded ahead of it the first time.
func (a *App) GetChatState(sessionID string) chat.State {
	if a.chat == nil {
		return chat.State{SessionID: sessionID, Items: []chat.Item{}}
	}
	a.loadChatHistory(sessionID)
	if meta, ok := a.sessionMeta(sessionID); ok {
		a.chat.SetCanUndoRewind(sessionID, len(meta.RewoundFrom) > 0)
	}
	snap := a.chat.Snapshot(sessionID)
	if meta, ok := a.sessionMeta(sessionID); ok && meta.View == sessionlaunch.ViewChat {
		adapter := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
		if (adapter == "" || adapter == "plain") && snap.Working {
			a.chat.SetWorking(sessionID, false)
			snap = a.chat.Snapshot(sessionID)
		}
	}
	return snap
}

// ChatSend sends the user's message with any attachments. While the agent
// is busy it waits in the queue. A send that fails is shown on the timeline
// as one recovery card, so it is not returned as an error too.
func (a *App) ChatSend(sessionID, prompt string, images []chat.Image) (ChatSendResult, error) {
	return a.chatSendUser(sessionID, prompt, images, false)
}

// ChatSteer is ChatSend from the chat box: while the agent works the message
// joins the turn under way (it reads it after its current step) when the
// agent can take it that way, and otherwise waits in the queue.
func (a *App) ChatSteer(sessionID, prompt string, images []chat.Image) (ChatSendResult, error) {
	return a.chatSendUser(sessionID, prompt, images, true)
}

func (a *App) chatSendUser(sessionID, prompt string, images []chat.Image, steer bool) (ChatSendResult, error) {
	res, err := a.sendUserMessage(sessionID, prompt, images, steer)
	var shown *chat.DeliveryError
	if errors.As(err, &shown) {
		return res, nil
	}
	return res, err
}

// sendUserMessage is chatSendUser that also reports a failure the timeline
// already shows, for a caller away from the chat.
func (a *App) sendUserMessage(sessionID, prompt string, images []chat.Image, steer bool) (ChatSendResult, error) {
	if a.chat == nil {
		return ChatSendResult{}, fmt.Errorf("chat is not ready")
	}
	if err := a.guardChatUser(sessionID); err != nil {
		return ChatSendResult{}, err
	}
	if meta, ok := a.sessionMeta(sessionID); ok && meta.View == sessionlaunch.ViewChat {
		adapter := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
		if adapter == "" || adapter == "plain" {
			return ChatSendResult{}, fmt.Errorf("Select an agent from the model menu before sending.")
		}
	}
	kept, res := a.acceptedAttachments(sessionID, images)
	queued, err := a.chat.SubmitUserSteer(sessionID, prompt, kept, steer)
	res.Queued = queued
	if err == nil {
		// Sending from where a rewind left off makes that rewind final.
		a.clearRewindHistory(sessionID)
		if !queued && a.guardUserLifecycle(sessionID) == nil {
			go a.applyChatPromptTitle(sessionID, prompt)
		}
		a.noteBotPrompt(sessionID)
		a.noteTeamUserMessage(sessionID, prompt)
	}
	return res, err
}

// ChatInterrupt stops the agent's turn at the user's request. What is
// queued waits until the user sends again.
func (a *App) ChatInterrupt(sessionID string) error {
	if err := a.guardChatUser(sessionID); err != nil {
		return err
	}
	if a.chat != nil {
		a.chat.HoldQueue(sessionID)
	}
	return a.interruptAgent(sessionID)
}

// ChatRetry resends the last user prompt.
func (a *App) ChatRetry(sessionID string) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardChatUser(sessionID); err != nil {
		return err
	}
	err := a.chat.Retry(sessionID)
	var shown *chat.DeliveryError
	if errors.As(err, &shown) {
		return nil
	}
	return err
}

// ChatSetAutoContinue has a turn the usage limit stopped carry on by itself
// once the limit resets, or not after all.
func (a *App) ChatSetAutoContinue(sessionID, itemID string, on bool) error {
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if err := a.guardChatUser(sessionID); err != nil {
		return err
	}
	return a.chat.SetAutoContinue(sessionID, itemID, on)
}

// ChatSetPermissionMode updates chat permission mode and nudges the agent CLI or ACP connection.
func (a *App) ChatSetPermissionMode(sessionID, mode string) (chat.State, error) {
	if a.chat == nil {
		return chat.State{SessionID: sessionID}, fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return a.chat.Snapshot(sessionID), err
	}
	was := a.chat.PermissionMode(sessionID)
	mode = chat.NormalizePermissionMode(mode)
	if conn, ok := a.acpConn(sessionID); ok {
		// Not every mode is available to every account or model: it stays on
		// the one that is actually in force.
		if err := conn.SetPermissionMode(mode); err != nil {
			return a.chat.SyncMeta(sessionID, was, "", ""), fmt.Errorf("The agent couldn't switch to that mode.")
		}
	}
	st := a.chat.SetPermissionMode(sessionID, mode)
	a.rememberChatChoices(sessionID)
	if a.chatRouted(sessionID) {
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
	a.rememberChatChoices(sessionID)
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

// applyChatChoices puts a model, effort and mode on a chat-view session for
// what comes next: on its live connection when there is one, else on the
// state its connection starts from. Empty values leave the session's own.
func (a *App) applyChatChoices(sessionID, model, effort, mode string) {
	if a.chat == nil || !a.isChatView(sessionID) {
		return
	}
	model, effort, mode = strings.TrimSpace(model), strings.TrimSpace(effort), strings.TrimSpace(mode)
	if model == "" && effort == "" && mode == "" {
		return
	}
	a.chat.SyncMeta(sessionID, mode, model, effort)
	a.rememberChatChoices(sessionID)
	if conn, ok := a.acpConn(sessionID); ok {
		if model != "" {
			_ = conn.SetModel(model)
		}
		if effort != "" {
			_ = conn.SetEffort(effort)
		}
		if mode != "" {
			_ = conn.SetPermissionMode(chat.NormalizePermissionMode(mode))
		}
	}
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

// GetChatSideState returns the side chat timeline.
func (a *App) GetChatSideState(sessionID string) chat.State {
	if a.chat == nil {
		return chat.State{SessionID: sessionID, Items: []chat.Item{}}
	}
	return a.chat.SideSnapshot(sessionID)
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
	return a.typePrompt(sessionID, prompt)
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

// ConversationBrief is the session's conversation as the hand-off another
// agent would be given.
func (a *App) ConversationBrief(sessionID string) string {
	return a.briefFor(sessionID, sessionhandoff.Options{})
}

// ChatSwitchBrief is the hand-off a chat's next agent would start with, for
// the user to go over first.
func (a *App) ChatSwitchBrief(sessionID, adapterID string) string {
	return a.briefFor(sessionID, sessionhandoff.Options{
		Limit: sessionhandoff.MaxInlineChars, CanLookUp: a.hasControlTools(adapterID),
	})
}

func (a *App) briefFor(sessionID string, opts sessionhandoff.Options) string {
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return ""
	}
	from := agentName(sessionAdapterID(meta.AdapterID, meta.AgentCLI))
	if from == "" {
		from = "agent"
	}
	var items []sessionhandoff.Item
	for _, it := range a.conversationItems(meta) {
		items = append(items, sessionhandoff.Item{
			Kind: it.Kind, Text: it.Text, Name: it.Name, Summary: it.Summary,
			Status: it.Status, ImageCount: it.ImageCount, Answers: it.Answers,
		})
	}
	if len(items) == 0 {
		if text := a.terminalTail(sessionID, handoffTerminalChars); text != "" {
			items = []sessionhandoff.Item{{Kind: "user", Text: "(from the terminal)"}, {Kind: "assistant", Text: text}}
		}
	}
	return sessionhandoff.Brief(sessionhandoff.Source{
		SessionID: sessionID, Name: meta.Name, Cwd: meta.Cwd, Agent: from,
	}, items, opts)
}

// handoffTerminalChars is how much of a terminal's output stands in for a
// conversation the agent keeps no readable record of.
const handoffTerminalChars = 8000

func (a *App) terminalTail(sessionID string, limit int) string {
	if a.scrollback == nil {
		return ""
	}
	raw, _ := a.scrollback.Snapshot(sessionID)
	if len(raw) > limit {
		raw = raw[len(raw)-limit:]
	}
	return strings.TrimSpace(strings.ToValidUTF8(stripANSICodes(string(raw)), ""))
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
	a.warmChat(sess.ID)
	if a.app != nil {
		a.emit("bots:changed")
		if showBubble && !a.mainInFront() {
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
	var worktreePaths []string
	_ = a.store.Update(func(cfg *config.AppConfig) {
		kept := cfg.Bots[:0]
		for _, b := range cfg.Bots {
			if b.ID == botID {
				sessionID = b.SessionID
				worktreePaths = append([]string(nil), b.WorktreeIDs...)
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
		a.removeSessionMeta(sid)
		a.stopSession(sid)
	}
	if sessionID != "" {
		a.removeSessionMeta(sessionID)
		a.stopSession(sessionID)
	}
	if len(worktreePaths) > 0 {
		go a.sweepWorktreePaths(worktreePaths)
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

// defaultAdapterID is the configured default agent, else the first one
// installed (then the first one on PATH). "" when there is none.
func (a *App) defaultAdapterID() string {
	if a.store != nil {
		if id := strings.TrimSpace(a.store.Get().DefaultAdapterID); id != "" && id != "plain" && !a.isProviderDisabled(id) {
			return id
		}
	}
	dataDir := ""
	if a.store != nil {
		dataDir = a.store.DataDir()
	}
	clis := agentcli.ListCLIs(dataDir)
	for _, cli := range clis {
		if cli.ID != "plain" && cli.Installed && !a.isProviderDisabled(cli.ID) {
			return cli.ID
		}
	}
	for _, cli := range clis {
		if cli.ID != "plain" && cli.Available && !a.isProviderDisabled(cli.ID) {
			return cli.ID
		}
	}
	return ""
}

// DefaultAdapterID returns the preferred agent id for new sessions, bots and teams.
func (a *App) DefaultAdapterID() string {
	return a.defaultAdapterID()
}

// SaveDefaultAdapterID stores the preferred agent id (empty clears).
func (a *App) SaveDefaultAdapterID(id string) error {
	if a.store == nil {
		return fmt.Errorf("not ready")
	}
	id = strings.TrimSpace(id)
	if err := a.store.Update(func(cfg *config.AppConfig) {
		cfg.DefaultAdapterID = id
		if id != "" && cfg.DisabledProviders != nil {
			delete(cfg.DisabledProviders, id)
		}
	}); err != nil {
		return err
	}
	if a.app != nil && !a.shuttingDown {
		a.emit("providers:changed", nil)
	}
	return nil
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
		a.refreshTrayMenu()
	}
	// A live chat connection streams its own timeline; hook cards would repeat it.
	if _, live := a.acpConn(sessionID); live {
		return
	}
	if a.chat != nil {
		a.chat.ObserveAgent(sessionID, intentType, payload)
	}
}
