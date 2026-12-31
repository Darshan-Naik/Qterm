package main

import (
	"fmt"
	"os"
	"strings"
	"sync"
	"sync/atomic"

	"github.com/google/uuid"

	"qterm/internal/activity"
	"qterm/internal/agentcli"
	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/orchestrators"
	"qterm/internal/sessionhandoff"
)

type acpSession struct {
	conn     core.ChatConnection
	host     *chatHostBridge
	started  core.ChatStartOptions
	adapter  string
	cwd      string
	resumeID string
	// Choice sync to conn is serialised and coalesced per session so rapid
	// model/effort/mode clicks skip superseded RPCs.
	syncMu  sync.Mutex
	syncSeq atomic.Int64
	applied chat.Choices // last choices applied to conn; guarded by syncMu
}

// ChatProviderModels groups the known models for one agent provider in the model picker.
type ChatProviderModels struct {
	AdapterID    string           `json:"adapterId"`
	Name         string           `json:"name"`
	Installed    bool             `json:"installed"`
	Available    bool             `json:"available"`
	SupportsChat bool             `json:"supportsChat"`
	SupportsFork bool             `json:"supportsFork"`
	Models       []chat.ModelInfo `json:"models"`
}

// ChatModelsSnap is the complete model & provider snapshot for one chat session.
type ChatModelsSnap struct {
	SessionID     string               `json:"sessionId"`
	AdapterID     string               `json:"adapterId"`
	CurrentModel  string               `json:"currentModel,omitempty"`
	CurrentEffort string               `json:"currentEffort,omitempty"`
	SupportsFork  bool                 `json:"supportsFork"`
	Models        []chat.ModelInfo     `json:"models"`
	Providers     []ChatProviderModels `json:"providers"`
}

type chatContextSnap struct {
	Used  int    `json:"used"`
	Max   int    `json:"max"`
	Model string `json:"model,omitempty"`
	// Bumped on each update, so a slow read can't overwrite a newer one.
	version int64
}

// chatHostBridge is what one connection reports to. It goes quiet once its
// connection is closed: the process takes a moment to exit, by when the
// session may have another.
type chatHostBridge struct {
	app       *App
	sessionID string
	retired   atomic.Bool
}

// acpStart is a connection being opened; later callers wait on done.
type acpStart struct {
	done      chan struct{}
	conn      core.ChatConnection
	host      *chatHostBridge
	err       error
	cancelled bool // closed while starting: drop the connection when it lands
}

// ensureACP returns the session's chat connection, opening it if needed.
// Concurrent callers share one start.
func (a *App) ensureACP(sessionID string) (core.ChatConnection, error) {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return nil, fmt.Errorf("session not found")
	}
	a.acpMu.Lock()
	if a.acpSessions == nil {
		a.acpSessions = map[string]*acpSession{}
	}
	if a.acpStarts == nil {
		a.acpStarts = map[string]*acpStart{}
	}
	if s := a.acpSessions[sessionID]; s != nil && s.conn != nil {
		conn := s.conn
		a.acpMu.Unlock()
		return conn, nil
	}
	if st := a.acpStarts[sessionID]; st != nil {
		a.acpMu.Unlock()
		<-st.done
		return st.conn, st.err
	}
	st := &acpStart{done: make(chan struct{}), host: &chatHostBridge{app: a, sessionID: sessionID}}
	a.acpStarts[sessionID] = st
	a.acpMu.Unlock()

	conn, sess, err := a.startACP(sessionID, st.host)

	a.acpMu.Lock()
	if a.acpStarts[sessionID] == st {
		delete(a.acpStarts, sessionID)
	}
	if err == nil && st.cancelled {
		err = fmt.Errorf("The session was closed.")
	} else if err == nil {
		a.acpSessions[sessionID] = sess
	}
	a.acpMu.Unlock()
	if err != nil && conn != nil {
		conn.Close()
		conn = nil
	}
	st.conn, st.err = conn, err
	close(st.done)
	if err == nil {
		if a.chat != nil {
			a.chat.SetSteers(sessionID, core.CanSteer(conn), core.MidTurnChanges(conn))
		}
		a.watchServers(sessionID, conn)
		a.chatCLIStarted(sessionID)
		go func() {
			a.applyChoicesMadeWhileStarting(sessionID, sess)
			a.syncACPCatalog(sessionID, sess.adapter, sess.cwd, conn)
		}()
	} else {
		a.noteSignInNeeded(sessionID, err)
	}
	return conn, err
}

// startACP opens a chat connection for the session.
func (a *App) startACP(sessionID string, host *chatHostBridge) (core.ChatConnection, *acpSession, error) {
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return nil, nil, fmt.Errorf("session not found")
	}
	adapterID := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	provider, ok := a.chatProvider(adapterID)
	if !ok {
		return nil, nil, fmt.Errorf("This agent has no chat mode.")
	}
	if err := a.checkChatCLI(sessionID, adapterID); err != nil {
		return nil, nil, err
	}
	a.plugins.wait(adapterID, pluginGateWait)
	cwd := a.chatCwd(meta)
	opts := core.ChatStartOptions{
		SessionID:      sessionID,
		Cwd:            cwd,
		ResumeID:       meta.AgentSessionID,
		PermissionMode: chat.ModeAsk,
		Instructions:   a.chatInstructions(meta),
		MCPServers:     a.acpMCPServers(sessionID),

		AutoCompactWindow: a.autoCompactWindow(sessionID, adapterID),
	}
	if a.chat != nil {
		// Bots, their workers and team members run unattended.
		if a.runsUnattended(sessionID) {
			a.chat.SyncMeta(sessionID, a.unattendedMode(sessionID), "", "")
		}
		if a.chatCatalog != nil && a.chatCatalog.HasRun(adapterID) {
			a.chat.CarryEffort(sessionID, a.levelsOf(adapterID, a.chat.Model(sessionID)))
		}
		a.fitMode(sessionID)
		now := a.chat.InForce(sessionID)
		opts.PermissionMode, opts.Model, opts.Effort = now.Mode, now.Model, now.Effort
		opts.Boosts = a.boostsInForce(sessionID)
	}
	// A team role that doesn't write starts read-only, every time its agent
	// (re)starts.
	opts.ReadOnly = a.seatReadOnly(sessionID)
	opts.ReadDirs = a.seatReadDirs(sessionID, cwd)
	// A bot's own chat is where the user is, so a safety-check block becomes
	// a question there rather than a dead end.
	if _, isBot := a.botForOwnSession(sessionID); isBot {
		opts.AskWhenBlocked = true
		opts.DisallowedTools = core.HelperTools
		opts.StepGate = a.botStepGate(sessionID)
	}
	_, opts.NewInstructions = a.newRoles.LoadAndDelete(sessionID)
	conn, err := provider.StartChat(opts, host)
	if err != nil {
		if opts.NewInstructions {
			a.newRoles.Store(sessionID, struct{}{}) // for the next try
		}
		return nil, nil, err
	}
	return conn, &acpSession{
		conn: conn, host: host, started: opts, adapter: adapterID, cwd: cwd, resumeID: opts.ResumeID,
		applied: chat.Choices{Mode: opts.PermissionMode, Model: opts.Model, Effort: opts.Effort, Boosts: opts.Boosts},
	}, nil
}

// applyChoicesMadeWhileStarting: the pickers are usable while the agent comes
// up, and a choice made in that window reached no one.
func (a *App) applyChoicesMadeWhileStarting(sessionID string, sess *acpSession) {
	_ = a.syncConnChoices(sessionID, sess, "")
}

// keepModels records the models an agent lists, and returns them with what is
// known of each besides.
func (a *App) keepModels(adapterID string, list []core.ChatModel) []chat.ModelInfo {
	if a.chatCatalog == nil {
		return list
	}
	return a.chatCatalog.RememberModels(adapterID, list)
}

// learnDefaultEffort keeps the effort an agent says it runs its model at with
// none chosen, so a chat not started yet can name it. Reports whether that was news.
func (a *App) learnDefaultEffort(sessionID, reported string) bool {
	if reported == "" || a.chatCatalog == nil {
		return false
	}
	if model, effort := a.chat.OwnEffort(sessionID); effort == reported {
		return a.chatCatalog.RememberDefaultEffort(a.sessionAdapter(sessionID), model, effort)
	}
	return false
}

func (a *App) syncACPCatalog(sessionID, adapterID, cwd string, conn core.ChatConnection) {
	if conn == nil {
		return
	}
	if list, err := conn.ListModels(); err == nil {
		a.modelsListed(sessionID, adapterID, conn, list)
	}
	if cmds, err := conn.ListCommands(); err == nil && len(cmds) > 0 {
		if a.chatCatalog != nil {
			mapped := make([]chat.CommandInfo, 0, len(cmds))
			for _, c := range cmds {
				mapped = append(mapped, chat.CommandInfo{
					Name:         c.Name,
					Description:  c.Description,
					ArgumentHint: c.ArgumentHint,
				})
			}
			a.chatCatalog.RememberCommands(adapterID, cwd, mapped)
		}
		a.emit("chat:commands", map[string]any{
			"sessionId": sessionID,
			"commands":  cmds,
		})
	}
}

func (a *App) buildChatModelsSnap(sessionID, adapterID string, liveModels []chat.ModelInfo) ChatModelsSnap {
	dataDir := ""
	if a.store != nil {
		dataDir = a.store.DataDir()
	}
	clis := agentcli.ListCLIs(dataDir)
	providers := make([]ChatProviderModels, 0, len(clis))
	for _, cli := range clis {
		if cli.ID == "plain" {
			continue
		}
		if a.isProviderDisabled(cli.ID) && cli.ID != adapterID {
			continue
		}
		if !cli.Installed && !cli.Available && cli.ID != adapterID {
			continue
		}
		// A chat can only move to an agent that has a chat view.
		if !cli.Features.Chat && cli.ID != adapterID {
			continue
		}
		var list []chat.ModelInfo
		if cli.ID == adapterID && len(liveModels) > 0 {
			list = liveModels
		} else if a.chatCatalog != nil {
			list = a.chatCatalog.KnownModels(cli.ID)
		} else {
			list = chat.DefaultModelsForAdapter(cli.ID)
		}
		if list == nil {
			list = []chat.ModelInfo{}
		}
		providers = append(providers, ChatProviderModels{
			AdapterID:    cli.ID,
			Name:         cli.Name,
			Installed:    cli.Installed,
			Available:    cli.Available,
			SupportsChat: cli.Features.Chat,
			SupportsFork: cli.Features.Fork,
			Models:       list,
		})
	}

	var currentModels []chat.ModelInfo
	if len(liveModels) > 0 {
		currentModels = liveModels
	} else if adapterID != "" {
		if a.chatCatalog != nil {
			currentModels = a.chatCatalog.KnownModels(adapterID)
		} else {
			currentModels = chat.DefaultModelsForAdapter(adapterID)
		}
	}
	if currentModels == nil {
		currentModels = []chat.ModelInfo{}
	}

	curModel := ""
	curEffort := ""
	if a.chat != nil && sessionID != "" {
		st := a.chat.Snapshot(sessionID)
		curModel = st.Model
		curEffort = st.Effort
	}

	_, canFork := a.chatForker(adapterID)
	return ChatModelsSnap{
		SessionID:     sessionID,
		AdapterID:     adapterID,
		CurrentModel:  curModel,
		CurrentEffort: curEffort,
		SupportsFork:  canFork,
		Models:        currentModels,
		Providers:     providers,
	}
}

// ChatSessionModels returns the live or remembered model catalog for a chat session
// along with every available provider and its models.
func (a *App) ChatSessionModels(sessionID string) ChatModelsSnap {
	sessionID = strings.TrimSpace(sessionID)
	adapterID := ""
	cwd := ""
	if meta, ok := a.sessionMeta(sessionID); ok {
		adapterID = sessionAdapterID(meta.AdapterID, meta.AgentCLI)
		cwd = a.chatCwd(meta)
	}
	if adapterID == "" {
		adapterID = a.defaultAdapterID()
	}
	own := adapterID
	if next := a.answering(sessionID); next != "" {
		adapterID = next
	}

	var liveModels []chat.ModelInfo
	if conn, ok := a.acpConn(sessionID); ok {
		if list, err := conn.ListModels(); err == nil && len(list) > 0 {
			if list = a.keepModels(own, list); own == adapterID {
				liveModels = list
			}
		}
	} else if sessionID != "" && a.chatRouted(sessionID) {
		// Warm the connection in the background so real models arrive promptly.
		a.warmChat(sessionID)
	}

	// Push remembered slash commands for this adapter + folder right away.
	if a.chatCatalog != nil && sessionID != "" && cwd != "" {
		if cmds := a.chatCatalog.KnownCommands(adapterID, cwd); len(cmds) > 0 {
			a.emit("chat:commands", map[string]any{
				"sessionId": sessionID,
				"commands":  cmds,
			})
		}
	}

	return a.buildChatModelsSnap(sessionID, adapterID, liveModels)
}

// ChatSetEffort updates reasoning effort for a chat session.
func (a *App) ChatSetEffort(sessionID, effort string) (chat.State, error) {
	if a.chat == nil {
		return chat.State{SessionID: sessionID}, fmt.Errorf("chat is not ready")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return a.chat.Snapshot(sessionID), err
	}
	effort = strings.TrimSpace(effort)
	if next := a.chat.Next(sessionID); next != nil {
		next.Chosen.Effort, next.EffortSet = effort, true
		return a.keepNextChoice(sessionID, *next), nil
	}
	st := a.chat.SetEffort(sessionID, effort)
	a.chooseForChat(sessionID)
	if s, ok := a.acpSession(sessionID); ok {
		if err := a.syncConnChoices(sessionID, s, ""); err != nil {
			return st, err
		}
	}
	return st, nil
}

func (a *App) acpMCPServers(sessionID string) []map[string]any {
	exe, _ := os.Executable()
	if exe == "" {
		return nil
	}
	token := ""
	dataDir := ""
	if a.store != nil {
		dataDir = a.store.DataDir()
		if t, err := core.LoadOrCreateToken(dataDir); err == nil {
			token = t
		}
	}
	server := core.QtermMCPServer(exe, dataDir, token)
	envMap, _ := server["env"].(map[string]any)
	if envMap == nil {
		envMap = map[string]any{}
	}
	if a.bridge != nil {
		if baseURL := a.bridge.BaseURL(); baseURL != "" {
			envMap["QTERM_BRIDGE_URL"] = baseURL
		}
		if tok := a.bridge.Token(); tok != "" {
			envMap["QTERM_BRIDGE_TOKEN"] = tok
		}
	}
	if a.control != nil && a.control.Path() != "" {
		envMap[control.EnvSocket] = a.control.Path()
	}
	envMap["QTERM_SESSION_ID"] = sessionID
	envList := make([]any, 0, len(envMap))
	for k, v := range envMap {
		envList = append(envList, map[string]any{"name": k, "value": fmt.Sprint(v)})
	}
	args, _ := server["args"].([]any)
	return []map[string]any{{
		"name":    "qterm",
		"command": server["command"],
		"args":    args,
		"env":     envList,
	}}
}

// closeACP ends a session's chat agent, and whatever it had under way.
func (a *App) closeACP(sessionID string) {
	a.dropACP(sessionID)
	if a.chat != nil {
		a.chat.AgentGone(sessionID)
	}
}

// dropACP lets go of a session's chat connection.
func (a *App) dropACP(sessionID string) {
	a.acpMu.Lock()
	s := a.acpSessions[sessionID]
	delete(a.acpSessions, sessionID)
	if s != nil && s.host != nil {
		s.host.retired.Store(true)
	}
	if st := a.acpStarts[sessionID]; st != nil {
		st.cancelled = true
		st.host.retired.Store(true)
		delete(a.acpStarts, sessionID)
	}
	a.acpMu.Unlock()
	if s != nil && s.conn != nil {
		s.conn.Close()
	}
	if a.chat != nil {
		a.chat.SetSteers(sessionID, false, nil)
	}
	a.approvalMu.Lock()
	for id, ch := range a.approvals {
		if strings.HasPrefix(id, sessionID+"\x00") {
			close(ch)
			delete(a.approvals, id)
		}
	}
	a.approvalMu.Unlock()
}

// closeAllACP tears down every live chat connection and pending approval so
// quitting never leaves agent subprocesses running in the background.
func (a *App) closeAllACP() {
	a.acpMu.Lock()
	conns := make([]core.ChatConnection, 0, len(a.acpSessions))
	for id, s := range a.acpSessions {
		if s != nil && s.conn != nil {
			conns = append(conns, s.conn)
		}
		delete(a.acpSessions, id)
	}
	for _, st := range a.acpStarts {
		if st != nil {
			st.cancelled = true
		}
	}
	a.acpMu.Unlock()

	for _, c := range conns {
		c.Close()
	}

	a.approvalMu.Lock()
	for id, ch := range a.approvals {
		close(ch)
		delete(a.approvals, id)
	}
	a.approvalMu.Unlock()
}

func (a *App) acpSession(sessionID string) (*acpSession, bool) {
	a.acpMu.Lock()
	defer a.acpMu.Unlock()
	s := a.acpSessions[sessionID]
	if s == nil || s.conn == nil {
		return nil, false
	}
	return s, true
}

func (a *App) acpConn(sessionID string) (core.ChatConnection, bool) {
	s, ok := a.acpSession(sessionID)
	if !ok {
		return nil, false
	}
	return s.conn, true
}

// syncConnChoices pushes the session's current choices to its live connection,
// serialised per session and coalesced so rapid picks skip superseded RPCs.
// prevMode, when non-empty, is restored if the agent refuses the new mode.
func (a *App) syncConnChoices(sessionID string, s *acpSession, prevMode string) error {
	if s == nil || s.conn == nil || a.chat == nil {
		return nil
	}
	seq := s.syncSeq.Add(1)
	s.syncMu.Lock()
	defer s.syncMu.Unlock()
	if s.syncSeq.Load() != seq {
		return nil
	}
	want := a.chat.InForce(sessionID)
	want.Boosts = a.boostsInForce(sessionID)
	modelChanged := want.Model != "" && want.Model != s.applied.Model
	modeChanged := want.Mode != s.applied.Mode

	// Out of a mode the new model doesn't have before it is on it, and into one
	// only it has after.
	leaving := modeChanged && modelChanged && a.chat.Choices(sessionID).Mode != want.Mode
	if modeChanged && (leaving || !modelChanged) {
		if err := s.conn.SetPermissionMode(want.Mode); err != nil {
			if prevMode != "" && s.syncSeq.Load() == seq {
				a.chat.SyncMeta(sessionID, prevMode, "", "")
				a.rememberChatChoices(sessionID)
			}
			return fmt.Errorf("The agent couldn't switch to that mode.")
		}
		s.applied.Mode = want.Mode
	}
	if s.syncSeq.Load() != seq {
		return nil
	}
	if modelChanged {
		if err := s.conn.SetModel(want.Model); err != nil {
			return err
		}
		s.applied.Model = want.Model
	}
	if s.syncSeq.Load() != seq {
		return nil
	}
	if modeChanged && modelChanged && !leaving {
		if err := s.conn.SetPermissionMode(want.Mode); err != nil {
			if prevMode != "" && s.syncSeq.Load() == seq {
				a.chat.SyncMeta(sessionID, prevMode, "", "")
				a.rememberChatChoices(sessionID)
			}
			return fmt.Errorf("The agent couldn't switch to that mode.")
		}
		s.applied.Mode = want.Mode
	}
	if s.syncSeq.Load() != seq {
		return nil
	}
	// Some agents reset effort and boosts when changing models, so re-send on modelChanged.
	if modelChanged || want.Effort != s.applied.Effort {
		if err := s.conn.SetEffort(want.Effort); err != nil {
			return err
		}
		s.applied.Effort = want.Effort
	}
	if s.syncSeq.Load() != seq {
		return nil
	}
	if s.applied.Boosts != want.Boosts || (modelChanged && want.Boosts != (chat.Boosts{})) {
		if err := core.SetChatBoosts(s.conn, want.Boosts); err != nil {
			return err
		}
		s.applied.Boosts = want.Boosts
	}
	return nil
}

// liveConn is acpConn, waiting for an agent that is still starting: it was
// just restarted, or the chat was just opened.
func (a *App) liveConn(sessionID string) (core.ChatConnection, bool) {
	a.acpMu.Lock()
	st := a.acpStarts[sessionID]
	a.acpMu.Unlock()
	if st != nil {
		<-st.done
	}
	return a.acpConn(sessionID)
}

func (a *App) deliverViaACP(sessionID, prompt string, d chat.Delivery) error {
	// What came before is loaded before the agent has the message: read later,
	// its record would hold this turn as well, and show it twice.
	a.loadChatHistory(sessionID)
	conn, err := a.ensureACP(sessionID)
	if err != nil {
		return err
	}
	// The first message to an agent the chat was switched to carries the
	// conversation so far; the timeline shows only what the user wrote.
	if waiting, ok := a.handoffsWaiting().Get(sessionID); ok && !d.Now {
		prompt = sessionhandoff.WrapInline(waiting.FromAgent, waiting.Brief, prompt)
		defer a.handoffsWaiting().Clear(sessionID)
	}
	if r, ok := conn.(core.ChatRecordedSender); ok && d.UUID != "" {
		r.SendRecorded(prompt, d.Images, d.Now, d.UUID)
		return nil
	}
	conn.Send(prompt, d.Images, d.Now)
	return nil
}

func (a *App) adapterSupportsChat(sessionID string) bool {
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return false
	}
	_, ok = a.chatProvider(sessionAdapterID(meta.AdapterID, meta.AgentCLI))
	return ok
}

// ChatAnswerApproval answers a pending agent permission or question.
func (a *App) ChatAnswerApproval(sessionID, approvalID, decision string, answers map[string]string) error {
	return a.ChatRespondApproval(sessionID, approvalID, chat.ApprovalResponse{Decision: decision, Answers: answers})
}

// ChatRespondApproval answers a pending approval in full: an edited plan,
// a tool server form's values, or a note sent back with a deny. A session the
// user may only read is no exception: its agent is stopped on them, and
// nobody else can answer.
func (a *App) ChatRespondApproval(sessionID, approvalID string, resp chat.ApprovalResponse) error {
	sessionID = strings.TrimSpace(sessionID)
	approvalID = strings.TrimSpace(approvalID)
	if sessionID == "" || approvalID == "" {
		return fmt.Errorf("Need a session and an approval id.")
	}
	key := sessionID + "\x00" + approvalID
	a.approvalMu.Lock()
	ch := a.approvals[key]
	delete(a.approvals, key)
	a.approvalMu.Unlock()
	if ch == nil {
		return fmt.Errorf("That approval is gone.")
	}
	select {
	case ch <- resp:
		return nil
	default:
		return fmt.Errorf("That approval is gone.")
	}
}

func (h *chatHostBridge) UpsertItem(item chat.Item) {
	if h.retired.Load() {
		return
	}
	if h.app.chat != nil {
		h.app.chat.UpsertItem(h.sessionID, item)
	}
	if item.Kind == "tool" && item.Name == "Skill" {
		h.app.noteSkillUse(h.sessionID, orchestrators.SkillFromToolInput(item.Input, item.Summary))
	}
}

func (h *chatHostBridge) SetWorking(working bool) {
	if h.retired.Load() {
		return
	}
	if h.app.chat != nil {
		h.app.chat.SetWorking(h.sessionID, working)
	}
}

func (h *chatHostBridge) SetMeta(meta core.ChatMeta) {
	if h.app.chat == nil || h.retired.Load() {
		return
	}
	h.app.chat.ReportMeta(h.sessionID, meta.PermissionMode, meta.Model, meta.EffortInUse)
	learned := h.app.learnDefaultEffort(h.sessionID, meta.EffortInUse)
	if learned || (meta.Model != "" || meta.EffortInUse != "") {
		h.app.acpMu.Lock()
		s := h.app.acpSessions[h.sessionID]
		h.app.acpMu.Unlock()
		if s != nil && s.conn != nil && (learned || (h.app.chatCatalog != nil && !h.app.chatCatalog.HasRun(s.adapter))) {
			go h.app.syncACPCatalog(h.sessionID, s.adapter, s.cwd, s.conn)
		}
	}
}

func (h *chatHostBridge) SetResumeID(id string) {
	id = strings.TrimSpace(id)
	if id == "" || h.app.store == nil || h.retired.Load() {
		return
	}
	_ = h.app.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == h.sessionID {
				cfg.Sessions[i].AgentSessionID = id
				return
			}
		}
	})
	h.app.acpMu.Lock()
	if s := h.app.acpSessions[h.sessionID]; s != nil {
		s.resumeID = id
	}
	h.app.acpMu.Unlock()
}

func (h *chatHostBridge) SetCommands(commands []core.ChatCommand) {
	if h.retired.Load() {
		return
	}
	h.app.rememberCommands(h.sessionID, commands)
	h.app.emit("chat:commands", map[string]any{
		"sessionId": h.sessionID,
		"commands":  commands,
	})
}

func (h *chatHostBridge) SetContext(used, max int) {
	if h.retired.Load() {
		return
	}
	h.app.setChatContext(h.sessionID, used, max, -1)
}

// setChatContext records and pushes how full a conversation is. With
// ifVersion >= 0 it applies only when nothing newer landed since that
// version was read (a breakdown that took a while to count).
func (a *App) setChatContext(sessionID string, used, max int, ifVersion int64) {
	if max <= 0 {
		return
	}
	model := ""
	if a.chat != nil {
		model = a.chat.Model(sessionID)
	}
	a.chatCtxMu.Lock()
	if a.chatContext == nil {
		a.chatContext = map[string]chatContextSnap{}
	}
	prev := a.chatContext[sessionID]
	if ifVersion >= 0 && (prev.version != ifVersion || (prev.Used == used && prev.Max == max)) {
		a.chatCtxMu.Unlock()
		return
	}
	a.chatContext[sessionID] = chatContextSnap{Used: used, Max: max, Model: model, version: prev.version + 1}
	a.chatCtxMu.Unlock()
	if a.chat != nil {
		a.chat.SetContext(sessionID, used, max)
	}
	a.emit("chat:context", map[string]any{
		"sessionId": sessionID,
		"used":      used,
		"max":       max,
		"model":     model,
	})
}

func (h *chatHostBridge) SetSuggestion(text string) {
	if h.retired.Load() {
		return
	}
	if h.app.chat != nil {
		h.app.chat.SetSuggestion(h.sessionID, strings.TrimSpace(text))
	}
}

func (h *chatHostBridge) SetBackgroundTasks(tasks []chat.BackgroundTask) {
	if h.retired.Load() {
		return
	}
	if h.app.chat != nil {
		h.app.chat.SetBackgroundTasks(h.sessionID, tasks)
	}
}

func (h *chatHostBridge) SetTitle(title string) {
	if h.retired.Load() {
		return
	}
	h.app.applyChatAgentTitle(h.sessionID, title)
}

// ChatContext returns the last reported context meter for a chat session.
func (a *App) ChatContext(sessionID string) chatContextSnap {
	sessionID = strings.TrimSpace(sessionID)
	a.chatCtxMu.Lock()
	defer a.chatCtxMu.Unlock()
	if a.chatContext == nil {
		return chatContextSnap{}
	}
	return a.chatContext[sessionID]
}

func (h *chatHostBridge) RequestApproval(req core.ChatApproval, abort <-chan struct{}) (core.ChatApprovalResponse, error) {
	if h.retired.Load() {
		return core.ChatApprovalResponse{}, fmt.Errorf("cancelled")
	}
	return h.app.askInChat(h.sessionID, req, abort)
}

// askInChat puts something to the user in a session's chat and waits for the
// answer: what its agent asks, or a step the app wants their word on whatever
// the agent runs under. An error is no answer: the session closed, or abort.
func (a *App) askInChat(sessionID string, req chat.Approval, abort <-chan struct{}) (chat.ApprovalResponse, error) {
	id := strings.TrimSpace(req.ID)
	if id == "" {
		id = "approval"
	}
	req.ID = id
	key := sessionID + "\x00" + id
	ch := make(chan core.ChatApprovalResponse, 1)
	a.approvalMu.Lock()
	if a.approvals == nil {
		a.approvals = map[string]chan core.ChatApprovalResponse{}
	}
	a.approvals[key] = ch
	a.approvalMu.Unlock()

	a.approvalAdded(sessionID, req)
	answered := false
	defer func() { a.approvalSettled(sessionID, id, answered) }()

	select {
	case <-abort:
		a.approvalMu.Lock()
		delete(a.approvals, key)
		a.approvalMu.Unlock()
		return core.ChatApprovalResponse{}, fmt.Errorf("cancelled")
	case resp, ok := <-ch:
		if !ok {
			return core.ChatApprovalResponse{}, fmt.Errorf("cancelled")
		}
		answered = true
		return resp, nil
	}
}

func (h *chatHostBridge) Closed(errMsg string) {
	if h.retired.Load() {
		return
	}
	// Dropped, not closed: this turn ended by itself, and is reported as one.
	h.app.dropACP(h.sessionID)
	if h.app.chat == nil {
		return
	}
	// Whatever was running in the background went with the process.
	h.app.chat.SetBackgroundTasks(h.sessionID, nil)
	if errMsg != "" {
		fix := chat.Fix{Kind: "retry"}
		if strings.Contains(errMsg, acp.ErrSignIn) {
			fix.Kind = "sign-in"
		}
		notice := chat.Item{
			Kind: "notice", ID: "closed:" + uuid.NewString()[:8], Tone: "error",
			Text: "The agent's connection ended unexpectedly.\n" + errMsg, Fixes: []chat.Fix{fix},
		}
		h.app.chat.UpsertItem(h.sessionID, notice)
		if turn, _ := h.app.chat.Activity(h.sessionID); !turn.Working {
			// Outside a turn, the notice is the whole of it.
			h.app.chat.NoteFailure(h.sessionID)
			go h.app.turnFailed(h.sessionID, chat.FailureOf(notice), false)
		}
		h.app.chat.HoldQueue(h.sessionID)
		// Before the turn is marked over: a worker cut off mid-job hasn't
		// finished it.
		h.app.endJob(h.sessionID, bots.JobFailed, "The worker's agent stopped unexpectedly before reporting. "+errMsg)
	}
	h.app.chat.SetWorking(h.sessionID, false)
}

// SetCompacting has the session read as compacting while its agent summarises
// the conversation.
func (h *chatHostBridge) SetCompacting(on bool) {
	if h.retired.Load() {
		return
	}
	kind := activity.CompactEnd
	if on {
		kind = activity.CompactStart
	}
	h.app.activity.Apply(h.sessionID, activity.Event{Kind: kind})
}
