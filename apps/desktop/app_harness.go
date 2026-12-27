package main

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/ansitext"
	"qterm/internal/chat"
	"qterm/internal/chatimage"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/delegation"
	"qterm/internal/instructions"
	"qterm/internal/managed"
	"qterm/internal/project"
	ptymgr "qterm/internal/pty"
	"qterm/internal/sessionhandoff"
	"qterm/internal/sessionlaunch"
)

func (a *App) harnessState() managed.State {
	if a.store == nil {
		return managed.State{}
	}
	cfg := a.store.Get()
	st := managed.State{
		Bots:                make([]managed.Bot, 0, len(cfg.Bots)),
		BotJobs:             make([]managed.BotJob, 0, len(cfg.BotJobs)),
		Orchestrators:       make([]managed.Orchestrator, 0, len(cfg.Orchestrators)),
		OrchestratorMembers: make([]managed.OrchestratorMember, 0, len(cfg.OrchestratorMembers)),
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
	for _, t := range cfg.Orchestrators {
		st.Orchestrators = append(st.Orchestrators, managed.Orchestrator{ID: t.ID, Title: t.Title, LeadSessionID: t.LeadSessionID})
	}
	for _, m := range cfg.OrchestratorMembers {
		st.OrchestratorMembers = append(st.OrchestratorMembers, managed.OrchestratorMember{
			OrchestratorID: m.OrchestratorID, SessionID: m.SessionID, Role: m.Role, State: m.State,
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

type managedCacheSnapshot struct {
	store   *config.Store
	version uint64
	ids     map[string]struct{}
}

func (a *App) isManagedSessionFast(sessionID string) bool {
	if a.store == nil {
		return false
	}
	ver := a.store.Version()
	if snap := a.managedCache.Load(); snap != nil && snap.store == a.store && snap.version == ver {
		if len(snap.ids) == 0 {
			return false
		}
		_, ok := snap.ids[sessionID]
		return ok
	}
	st := a.harnessState()
	// Re-read version after building state; only cache if unchanged.
	verAfter := a.store.Version()
	ids := make(map[string]struct{}, len(st.BotJobs)+len(st.OrchestratorMembers))
	for _, j := range st.BotJobs {
		if j.SessionID != "" {
			ids[j.SessionID] = struct{}{}
		}
	}
	for _, m := range st.OrchestratorMembers {
		if m.SessionID != "" && managed.IsManaged(st, m.SessionID) {
			ids[m.SessionID] = struct{}{}
		}
	}
	if ver == verAfter {
		a.managedCache.Store(&managedCacheSnapshot{
			store:   a.store,
			version: ver,
			ids:     ids,
		})
	}
	_, ok := ids[sessionID]
	return ok
}

func (a *App) userMayType(sessionID string) bool {
	if !a.isManagedSessionFast(sessionID) {
		return true
	}
	return a.activity.State(sessionID).Blocked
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
	a.handoffs = control.NewHandoffStore(a.store.DataDir())
	a.follows = control.NewFollowRegistry()
	a.chat = chat.NewManager(
		func(ev chat.Event) {
			a.noteChatEvent(ev)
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
	a.chat.SetNextAgents(a.savedNext, a.handOverTo)
	a.chat.SetLimitKeeper(a.limitKeeper())
	a.chat.SetTurnObserver(a.onChatTurn)
	a.chat.SetStepObserver(a.onChatStep)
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

// SaveDefaultSessionView sets what new sessions open as: "chat" or "cli".
// An agent with no chat always opens in the terminal.
func (a *App) SaveDefaultSessionView(view string) error {
	if a.store == nil {
		return errAppNotReady()
	}
	view = sessionlaunch.NormalizeView(view)
	return a.store.Update(func(cfg *config.AppConfig) { cfg.DefaultSessionView = view })
}

// createAgentSession creates a session and, for an ordinary chat session,
// warms its chat connection. Sessions a bot or orchestrator owns are warmed by the
// caller once their records exist, so their standing instructions are known.
func (a *App) createAgentSession(spec sessionlaunch.Spec) (SessionDTO, error) {
	warm := spec.BotID == "" && spec.CreatedBy != "bot" && spec.CreatedBy != "orchestrator"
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
	if spec.BotID != "" || spec.CreatedBy == "bot" || spec.CreatedBy == "orchestrator" {
		if err := checkCrewAdapter(adapterID); err != nil {
			return SessionDTO{}, err
		}
	}
	// An agent that only has a terminal interface opens in one.
	if _, known := agentcli.Find(adapterID); known && view == sessionlaunch.ViewChat {
		if _, chats := a.chatProvider(adapterID); !chats {
			view = sessionlaunch.ViewCLI
		}
	}
	starting := a.startingChoices(spec)
	sess, err := a.pty.Create(ptymgr.CreateOpts{
		ID: spec.ID, Name: name, ProjectID: projectID, Cwd: cwd,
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
			ExtensionID:          spec.ExtensionID, Background: spec.Background,
			NameLocked: spec.NameFixed, Delegated: spec.Delegated,
		}
		if view == sessionlaunch.ViewChat {
			meta.Chat = starting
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
		if cmd, err := a.agentLaunchCommand(adapterID, agentcli.LaunchOptions{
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
	if meta, open := a.openTask(sessionID); open && view == sessionlaunch.ViewCLI {
		// A terminal has no way to say what came of it.
		a.endTask(meta, delegation.Stopped, "The user took it over in a terminal.", "")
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
	return res, shownInChat(err)
}

// shownInChat drops an error the timeline already shows as a failed send.
func shownInChat(err error) error {
	var shown *chat.DeliveryError
	if errors.As(err, &shown) {
		return nil
	}
	return err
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
	a.loadChatHistory(sessionID)
	queued, err := a.chat.SubmitUserSteer(sessionID, prompt, kept, steer)
	res.Queued = queued
	if err == nil {
		// Sending from where a rewind left off makes that rewind final.
		a.clearRewindHistory(sessionID)
		if !queued && a.guardUserLifecycle(sessionID) == nil {
			go a.applyChatPromptTitle(sessionID, prompt)
		}
		a.noteBotPrompt(sessionID)
		// Said mid-turn, it is a new ask with a budget of its own.
		a.budgets().Renew(sessionID)
		a.noteOrchestratorUserMessage(sessionID, prompt)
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
	return shownInChat(a.chat.Retry(sessionID))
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
	if next := a.chat.Next(sessionID); next != nil {
		next.Chosen.Mode = chat.NormalizePermissionMode(mode)
		a.startNextChatsWith(sessionID, next.AdapterID, func(c *config.ChatChoices) { setDefaultMode(c, next.Chosen.Mode) })
		return a.keepNext(sessionID, *next), nil
	}
	was := a.chat.PermissionMode(sessionID)
	adapterID := a.sessionAdapter(sessionID)
	mode = chat.ModeInForce(mode, a.agentModes(adapterID), a.knownModel(adapterID, a.chat.Model(sessionID)))
	if conn, ok := a.acpConn(sessionID); ok {
		// Not every mode is available to every account or model: it stays on
		// the one that is actually in force.
		if err := conn.SetPermissionMode(mode); err != nil {
			return a.chat.SyncMeta(sessionID, was, "", ""), fmt.Errorf("The agent couldn't switch to that mode.")
		}
	}
	st := a.chat.SetPermissionMode(sessionID, mode)
	a.chooseForChat(sessionID)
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
	model = strings.TrimSpace(model)
	if next := a.chat.Next(sessionID); next != nil {
		next.Chosen.Model = model
		return a.keepNextChoice(sessionID, *next), nil
	}
	levels := a.levelsOf(a.sessionAdapter(sessionID), model)
	st := a.chat.SetModel(sessionID, model, levels)
	a.chooseForChat(sessionID)
	mode, modeChanged := a.fitMode(sessionID)
	st.PermissionMode = mode
	if conn, ok := a.acpConn(sessionID); ok {
		return st, a.moveToModel(sessionID, conn, model, modeChanged)
	}
	if meta, ok := a.sessionMeta(sessionID); ok && meta.View == sessionlaunch.ViewChat && a.adapterSupportsChat(sessionID) {
		return st, nil
	}
	if model != "" {
		_ = a.deliverChatControl(sessionID, "/model "+model)
	}
	return st, nil
}

// moveToModel puts a running agent on a model, at the effort and with the boosts
// now in force: some agents put those back to the new model's own. modeChanged is
// whether its mode is another for it.
func (a *App) moveToModel(sessionID string, conn core.ChatConnection, model string, modeChanged bool) error {
	now := a.chat.InForce(sessionID)
	// Out of a mode the new model doesn't have before it is on it, and into one
	// only it has after.
	leaving := modeChanged && a.chat.Choices(sessionID).Mode != now.Mode
	if leaving {
		_ = conn.SetPermissionMode(now.Mode)
	}
	if model != "" {
		if err := conn.SetModel(model); err != nil {
			return err
		}
	}
	if modeChanged && !leaving {
		_ = conn.SetPermissionMode(now.Mode)
	}
	_ = conn.SetEffort(now.Effort)
	return a.applyBoosts(sessionID, true)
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
	adapterID := a.sessionAdapter(sessionID)
	// Named for a model only guessed at, the level is the agent's to turn down.
	if model != "" && (effort == "" || a.chatCatalog == nil || a.chatCatalog.HasRun(adapterID)) {
		a.chat.CarryEffort(sessionID, a.levelsOf(adapterID, model))
	}
	inForce, changed := a.fitMode(sessionID)
	a.rememberChatChoices(sessionID)
	if conn, ok := a.acpConn(sessionID); ok {
		if model != "" {
			_ = a.moveToModel(sessionID, conn, model, changed || mode != "")
			return
		}
		if effort != "" {
			_ = conn.SetEffort(effort)
		}
		if changed || mode != "" {
			_ = conn.SetPermissionMode(inForce)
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
	if a.chat != nil {
		if next := a.chat.Next(sessionID); next != nil && next.AdapterID == adapterID && next.Brief != "" {
			return next.Brief
		}
	}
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
		if text := a.terminalTail(sessionID, handoffTerminalChars); a.terminalWorthHanding(sessionID, text) {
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
	return strings.TrimSpace(strings.ToValidUTF8(ansitext.Plain(raw), ""))
}

// terminalWorthHanding reports whether a terminal with no chat yet is a
// conversation to hand over. The shell's opening prompt is not: a new session
// shows that before anyone has typed.
func (a *App) terminalWorthHanding(sessionID, text string) bool {
	if strings.TrimSpace(text) == "" {
		return false
	}
	if a.shells != nil {
		if _, ran := a.shells.Last(sessionID); ran || a.shells.Running(sessionID) {
			return true
		}
		if a.shells.AtOpeningPrompt(sessionID) {
			return false
		}
	}
	return !openingPromptOnly(text)
}

// openingPromptOnly is a transcript of a single line, which is the prompt
// before any command. A command leaves the line it was typed on and the next
// prompt, so at least two.
func openingPromptOnly(text string) bool {
	n := 0
	for _, line := range strings.Split(text, "\n") {
		if strings.TrimSpace(line) == "" {
			continue
		}
		n++
		if n > 1 {
			return false
		}
	}
	return n == 1
}

// DefaultAdapterID returns the preferred agent id for new sessions, bots and orchestrators.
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
		a.providersChanged()
	}
	return nil
}

// Orchestrator APIs live in app_orchestrators.go.

// observeHarnessIntent feeds hook intents into chat streaming cards.
func (a *App) observeHarnessIntent(intentType, sessionID string, payload map[string]any) {
	if sessionID == "" {
		return
	}
	// A chat's own connection streams its timeline and says when a turn is over.
	// Its agent runs the hooks too, and the first comes while it still starts:
	// "idle" then read as the turn having been stopped.
	if a.chatRouted(sessionID) {
		return
	}
	if a.chat != nil {
		a.chat.ObserveAgent(sessionID, intentType, payload)
	}
}
