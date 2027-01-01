package main

import (
	"fmt"
	"slices"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/sessionhandoff"
	"qterm/internal/sessionlaunch"
)

// Rewind, fork and side chat: all three copy the agent's saved transcript into
// a new conversation so the original stays untouched.

const sideChatPrompt = "This is a side conversation: a copy of the main conversation, opened so the user can ask a quick question about it without interrupting or adding to it. " +
	"Answer what is asked, concisely, from the conversation so far and anything you can read or look up: files, the web, and the tools of connected servers. " +
	"Do not carry on with the main task. Change something — edit a file, run a command, call a tool that writes — only when the user asks for it here; each such step is put to them to approve first, and the main conversation will not know it happened."

// sideChatReminder is said again beside each message: the prompt above is far
// behind by then, and a copy made mid-task reads as a task to finish. "hey" would
// set it working.
const sideChatReminder = "<system-reminder>\nThis message is in the side chat. The work in the conversation above is being done in the main conversation, not here: do not continue, finish, check or report on it unless the message asks. Reply to the message itself, and to a greeting with a greeting.\n</system-reminder>\n\n"

const sideExitWait = 5 * time.Second

// ChatRewindResult is returned when a conversation is rewound to a user message.
type ChatRewindResult struct {
	// Text of the rewound message so the UI can put it back in the composer.
	Text string `json:"text"`
	// What restoring the files did, when that was asked for.
	Files *core.ChatFileRewind `json:"files,omitempty"`
}

type sideChatSession struct {
	parentID       string
	sideID         string
	adapterID      string
	cwd            string
	parentResumeID string
	forker         core.ChatForker
	conn           core.ChatConnection
	resumeIDs      []string
	closed         chan struct{}
	closeOnce      sync.Once
}

func (s *sideChatSession) addResumeID(id string) {
	id = strings.TrimSpace(id)
	if id == "" || id == s.parentResumeID {
		return
	}
	for _, existing := range s.resumeIDs {
		if existing == id {
			return
		}
	}
	s.resumeIDs = append(s.resumeIDs, id)
}

func (s *sideChatSession) markClosed() {
	s.closeOnce.Do(func() {
		close(s.closed)
	})
}

type sideChatStart struct {
	done      chan struct{}
	side      *sideChatSession
	err       error
	cancelled bool
}

func sideSessionID(parentID string) string {
	return parentID + ":side"
}

func sideApprovalPrefix(parentID string) string {
	return sideSessionID(parentID) + "\x00"
}

func (a *App) chatForker(adapterID string) (core.ChatForker, bool) {
	provider, ok := a.chatProvider(adapterID)
	if !ok {
		return nil, false
	}
	return core.AsChatForker(provider)
}

// ── Rewind and undo rewind ───────────────────────────────────────────────────

// ChatRewindTo moves a chat session back to just before the given user message,
// saving the previous conversation id so the rewind can be undone until the
// user sends again.
func (a *App) ChatRewindTo(sessionID, itemID string) (ChatRewindResult, error) {
	return a.ChatRewindToWithFiles(sessionID, itemID, false)
}

// ChatRewindPreview counts the files rewinding to a message would put back;
// 0 when none could be (nothing changed since, or no snapshot was kept).
func (a *App) ChatRewindPreview(sessionID, itemID string) int {
	if a.chat == nil {
		return 0
	}
	msgUUID, _, ok := a.chat.UserMessage(strings.TrimSpace(sessionID), strings.TrimSpace(itemID))
	if !ok || msgUUID == "" {
		return 0
	}
	conn, ok := a.liveConn(strings.TrimSpace(sessionID))
	if !ok {
		return 0
	}
	rw, ok := conn.(core.ChatFileRewinder)
	if !ok {
		return 0
	}
	res, err := rw.RewindFiles(msgUUID, true)
	if err != nil || !res.OK {
		return 0
	}
	return res.FilesChanged
}

// ChatRewindToWithFiles is ChatRewindTo that can also put the files the
// agent changed since the message back the way they were.
func (a *App) ChatRewindToWithFiles(sessionID, itemID string, restoreFiles bool) (ChatRewindResult, error) {
	sessionID = strings.TrimSpace(sessionID)
	itemID = strings.TrimSpace(itemID)
	if a.chat == nil || a.store == nil {
		return ChatRewindResult{}, fmt.Errorf("chat is not ready")
	}
	if sessionID == "" || itemID == "" {
		return ChatRewindResult{}, fmt.Errorf("Need a session and a message.")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return ChatRewindResult{}, err
	}
	if a.chat.IsUnsettled(sessionID) {
		return ChatRewindResult{}, fmt.Errorf("The agent is still working. Stop it first, then rewind.")
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.Archived {
		return ChatRewindResult{}, fmt.Errorf("session not found")
	}
	msgUUID, msgText, ok := a.chat.UserMessage(sessionID, itemID)
	if !ok {
		return ChatRewindResult{}, fmt.Errorf("That message is no longer in the conversation.")
	}
	adapterID := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	forker, ok := a.chatForker(adapterID)
	if !ok || meta.AgentSessionID == "" {
		return ChatRewindResult{}, fmt.Errorf("This conversation can’t be rewound.")
	}
	cwd := a.chatCwd(meta)
	newResumeID, err := forker.ForkChat(core.ChatForkOptions{
		Cwd:        cwd,
		ResumeID:   meta.AgentSessionID,
		BeforeUUID: msgUUID,
		BeforeText: msgText,
	})
	if err != nil {
		return ChatRewindResult{}, err
	}
	// The copy first: it touches nothing, so if it fails the files and the
	// conversation are both as they were. Files are put back by the running
	// agent, which holds their snapshots, before the session moves off the
	// record they belong to.
	var files *core.ChatFileRewind
	if restoreFiles {
		files = a.rewindFiles(sessionID, msgUUID)
	}

	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == sessionID {
				cfg.Sessions[i].RewoundFrom = append(cfg.Sessions[i].RewoundFrom, cfg.Sessions[i].AgentSessionID)
				cfg.Sessions[i].AgentSessionID = newResumeID
				return
			}
		}
	})
	a.reloadChatForSession(sessionID, true)
	return ChatRewindResult{Text: msgText, Files: files}, nil
}

func (a *App) rewindFiles(sessionID, msgUUID string) *core.ChatFileRewind {
	conn, ok := a.liveConn(sessionID)
	rw, can := conn.(core.ChatFileRewinder)
	if !ok || !can || msgUUID == "" {
		return &core.ChatFileRewind{Error: "The agent isn’t running, so the files couldn’t be restored."}
	}
	res, err := rw.RewindFiles(msgUUID, false)
	if err != nil {
		return &core.ChatFileRewind{Error: err.Error()}
	}
	return &res
}

// ChatUndoRewind restores the conversation to where it stood before the last rewind.
func (a *App) ChatUndoRewind(sessionID string) error {
	sessionID = strings.TrimSpace(sessionID)
	if a.chat == nil || a.store == nil {
		return fmt.Errorf("chat is not ready")
	}
	if sessionID == "" {
		return fmt.Errorf("session not found")
	}
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	if a.chat.IsUnsettled(sessionID) {
		return fmt.Errorf("The agent is still working. Stop it first.")
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.Archived {
		return fmt.Errorf("session not found")
	}
	var prev string
	var more bool
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID != sessionID {
				continue
			}
			stack := cfg.Sessions[i].RewoundFrom
			if len(stack) == 0 {
				return
			}
			prev = stack[len(stack)-1]
			cfg.Sessions[i].RewoundFrom = stack[:len(stack)-1]
			cfg.Sessions[i].AgentSessionID = prev
			more = len(cfg.Sessions[i].RewoundFrom) > 0
			found = true
			return
		}
	})
	if !found {
		return fmt.Errorf("There’s no rewind to undo.")
	}
	a.reloadChatForSession(sessionID, more)
	return nil
}

func (a *App) clearRewindHistory(sessionID string) {
	if a.store != nil {
		_ = a.store.Update(func(cfg *config.AppConfig) {
			for i := range cfg.Sessions {
				if cfg.Sessions[i].ID == sessionID && len(cfg.Sessions[i].RewoundFrom) > 0 {
					cfg.Sessions[i].RewoundFrom = nil
					return
				}
			}
		})
	}
	if a.chat != nil {
		a.chat.SetCanUndoRewind(sessionID, false)
	}
}

// reloadChatForSession restarts the live connection and reloads the timeline
// after a rewind or undo pointed the session at another record.
func (a *App) reloadChatForSession(sessionID string, canUndoRewind bool) {
	a.closeACP(sessionID)
	a.forgetHistory(sessionID)
	if meta, ok := a.sessionMeta(sessionID); ok && a.chat != nil {
		a.chat.ResetTimeline(sessionID, a.readConversation(meta), canUndoRewind)
	}
	a.markHistoryLoaded(sessionID)
	if a.chatRouted(sessionID) {
		a.warmChat(sessionID)
	}
}

// ── Fork from a message (or whole session) ───────────────────────────────────

// ForkSessionFrom opens a sibling agent session on a copy of this conversation.
// When fromItemID is given, the copy stops just before that user message; when
// empty, the whole conversation is copied.
func (a *App) ForkSessionFrom(sessionID, fromItemID string) (SessionDTO, error) {
	sessionID = strings.TrimSpace(sessionID)
	fromItemID = strings.TrimSpace(fromItemID)
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.Archived {
		return SessionDTO{}, fmt.Errorf("session not found")
	}
	if fromItemID == "" {
		if err := a.guardUserLifecycle(sessionID); err != nil {
			return SessionDTO{}, err
		}
	} else if err := a.guardChatUser(sessionID); err != nil {
		return SessionDTO{}, err
	}
	if a.chat != nil && a.chat.IsUnsettled(sessionID) {
		return SessionDTO{}, fmt.Errorf("The agent is still working. Stop it first, then fork.")
	}
	adapterID := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	if adapterID == "" {
		adapterID = a.defaultAdapterID()
	}
	forker, hasForker := a.chatForker(adapterID)
	var newResumeID string
	forkedTranscript := false

	if fromItemID != "" {
		if !hasForker {
			return SessionDTO{}, fmt.Errorf("This agent can’t fork sessions.")
		}
		if meta.AgentSessionID == "" {
			return SessionDTO{}, fmt.Errorf("There’s no conversation to fork yet.")
		}
		if a.chat == nil {
			return SessionDTO{}, fmt.Errorf("chat is not ready")
		}
		msgUUID, msgText, found := a.chat.UserMessage(sessionID, fromItemID)
		if !found {
			return SessionDTO{}, fmt.Errorf("That message is no longer in the conversation.")
		}
		var err error
		newResumeID, err = forker.ForkChat(core.ChatForkOptions{
			Cwd:        a.chatCwd(meta),
			ResumeID:   meta.AgentSessionID,
			BeforeUUID: msgUUID,
			BeforeText: msgText,
		})
		if err != nil {
			return SessionDTO{}, err
		}
		forkedTranscript = true
	} else if hasForker && meta.AgentSessionID != "" {
		var err error
		newResumeID, err = forker.ForkChat(core.ChatForkOptions{
			Cwd:      a.chatCwd(meta),
			ResumeID: meta.AgentSessionID,
		})
		if err != nil {
			return SessionDTO{}, err
		}
		forkedTranscript = true
	}

	earlier := slices.Clone(meta.EarlierConversations)
	var handoff *sessionhandoff.Pending
	if !forkedTranscript {
		handoff, earlier = a.forkByHandoff(meta, adapterID, earlier)
	}

	view := sessionlaunch.NormalizeView(meta.View)
	name := strings.TrimSpace(meta.Name)
	if name == "" {
		name = "Session"
	}
	if !strings.HasSuffix(strings.ToLower(name), "(fork)") && !strings.HasSuffix(strings.ToLower(name), "fork") {
		name = name + " (fork)"
	}
	dto, err := a.createAgentSession(sessionlaunch.Spec{
		ProjectID: meta.ProjectID,
		Name:      name,
		Cwd:       meta.Cwd,
		AdapterID: adapterID,
		View:      view,
		ParentID:  sessionID,
		ExtraArgs: meta.ExtraArgs,
		ResumeID:  newResumeID,
		Earlier:   earlier,
	})
	if err != nil {
		if forkedTranscript && newResumeID != "" {
			_ = forker.DiscardChat(a.chatCwd(meta), newResumeID)
		}
		return SessionDTO{}, err
	}
	if a.chat != nil {
		prev := a.chat.Choices(sessionID)
		a.chat.SyncMeta(dto.ID, prev.Mode, prev.Model, prev.Effort)
		a.rememberChatChoices(dto.ID)
		if handoff != nil {
			_ = a.handoffsWaiting().Set(dto.ID, *handoff)
		}
	}
	return dto, nil
}

// forkByHandoff is a fork for when there is no record to copy: the agent
// can't, or has just been switched to and has nothing of its own yet. The
// new session starts on the hand-off instead, and shows the conversation it
// came from above.
func (a *App) forkByHandoff(meta config.SessionMeta, adapterID string, earlier []config.EarlierConversation) (*sessionhandoff.Pending, []config.EarlierConversation) {
	if waiting, ok := a.handoffsWaiting().Get(meta.ID); ok {
		return &waiting, earlier
	}
	if !a.isChatView(meta.ID) || meta.AgentSessionID == "" {
		return nil, earlier
	}
	brief := a.ChatSwitchBrief(meta.ID, adapterID)
	if brief == "" {
		return nil, earlier
	}
	return &sessionhandoff.Pending{FromAgent: agentName(adapterID), Brief: brief}, append(earlier, config.EarlierConversation{
		AdapterID: adapterID, ResumeID: meta.AgentSessionID, Cwd: a.chatCwd(meta),
	})
}

// ── Side chat (ephemeral forked conversation) ────────────────────────────────

// ChatSideSend asks the session's side chat a question, starting it from a
// temporary copy of the conversation on the first question.
func (a *App) ChatSideSend(sessionID, prompt string) error {
	sessionID = strings.TrimSpace(sessionID)
	prompt = strings.TrimSpace(prompt)
	if a.chat == nil {
		return fmt.Errorf("chat is not ready")
	}
	if sessionID == "" || prompt == "" {
		return fmt.Errorf("Need a session and a prompt.")
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.Archived {
		return fmt.Errorf("The session isn’t open.")
	}
	adapterID := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	provider, ok := a.chatProvider(adapterID)
	if !ok {
		return fmt.Errorf("This agent doesn’t support side chats.")
	}
	forker, ok := core.AsChatForker(provider)
	if !ok {
		return fmt.Errorf("This agent doesn’t support side chats.")
	}

	a.chat.AppendSideUser(sessionID, prompt)
	side, err := a.ensureSideChat(sessionID, meta, adapterID, provider, forker)
	if err != nil {
		a.chat.FailSideTurn(sessionID, err.Error())
		return err
	}
	// A command has to come first to be read as one.
	if !strings.HasPrefix(prompt, "/") {
		prompt = sideChatReminder + prompt
	}
	side.conn.Send(prompt, nil, false)
	return nil
}

// ChatSideInterrupt stops the side chat's current turn without touching the main session.
func (a *App) ChatSideInterrupt(sessionID string) error {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return nil
	}
	a.sideMu.Lock()
	side := a.sideChats[sessionID]
	var conn core.ChatConnection
	if side != nil {
		conn = side.conn
	}
	a.sideMu.Unlock()
	if conn != nil {
		return conn.Interrupt()
	}
	if a.chat != nil {
		a.chat.SetSideWorking(sessionID, false)
	}
	return nil
}

// ChatSideRespondApproval answers a pending approval raised inside a side chat.
func (a *App) ChatSideRespondApproval(sessionID, approvalID string, resp chat.ApprovalResponse) error {
	sessionID = strings.TrimSpace(sessionID)
	approvalID = strings.TrimSpace(approvalID)
	if sessionID == "" || approvalID == "" {
		return fmt.Errorf("Need a session and an approval id.")
	}
	if err := a.guardChatUser(sessionID); err != nil {
		return err
	}
	return a.answerApproval(sideApprovalPrefix(sessionID)+approvalID, resp)
}

// ChatSideClose closes the session's side chat and discards its temporary transcript.
func (a *App) ChatSideClose(sessionID string) error {
	a.closeSideChat(strings.TrimSpace(sessionID))
	return nil
}

func (a *App) ensureSideChat(
	parentID string,
	meta config.SessionMeta,
	adapterID string,
	provider core.ChatProvider,
	forker core.ChatForker,
) (*sideChatSession, error) {
	a.sideMu.Lock()
	if a.sideChats == nil {
		a.sideChats = map[string]*sideChatSession{}
	}
	if a.sideStarts == nil {
		a.sideStarts = map[string]*sideChatStart{}
	}
	if s := a.sideChats[parentID]; s != nil && s.conn != nil {
		a.sideMu.Unlock()
		return s, nil
	}
	if st := a.sideStarts[parentID]; st != nil {
		a.sideMu.Unlock()
		<-st.done
		return st.side, st.err
	}
	st := &sideChatStart{done: make(chan struct{})}
	a.sideStarts[parentID] = st
	a.sideMu.Unlock()

	side, err := a.startSideChat(parentID, meta, adapterID, provider, forker)

	a.sideMu.Lock()
	delete(a.sideStarts, parentID)
	cancelled := st.cancelled
	if err == nil && !cancelled {
		a.sideChats[parentID] = side
	}
	a.sideMu.Unlock()

	if cancelled {
		if side != nil {
			a.teardownSideChat(side)
		}
		err = fmt.Errorf("The side chat was closed.")
		side = nil
	}
	st.side, st.err = side, err
	close(st.done)
	return side, err
}

func (a *App) startSideChat(
	parentID string,
	meta config.SessionMeta,
	adapterID string,
	provider core.ChatProvider,
	forker core.ChatForker,
) (*sideChatSession, error) {
	cwd := a.chatCwd(meta)
	// Without a saved record yet (nothing sent, or not flushed), start blank.
	var resumeID string
	if meta.AgentSessionID != "" {
		if id, err := forker.ForkChat(core.ChatForkOptions{
			Cwd:      cwd,
			ResumeID: meta.AgentSessionID,
		}); err == nil {
			resumeID = id
		}
	}

	side := &sideChatSession{
		parentID:       parentID,
		sideID:         sideSessionID(parentID),
		adapterID:      adapterID,
		cwd:            cwd,
		parentResumeID: meta.AgentSessionID,
		forker:         forker,
		closed:         make(chan struct{}),
	}
	side.addResumeID(resumeID)

	var chosen chat.Choices
	if a.chat != nil {
		chosen = a.chat.InForce(parentID)
	}
	instructions := sideChatPrompt
	if userInstr := strings.TrimSpace(a.ResolveAgentInstructions(adapterID)); userInstr != "" {
		instructions = userInstr + "\n\n" + sideChatPrompt
	}

	host := &sideChatHostBridge{app: a, side: side}
	a.waitForAgent(adapterID, nil)
	parent, _ := a.sessionMeta(parentID)
	env, err := a.readyAccount(adapterID, a.accountOf(parent))
	if err != nil {
		return nil, err
	}
	conn, err := provider.StartChat(core.ChatStartOptions{
		SessionID:      side.sideID,
		Cwd:            cwd,
		Env:            env,
		ResumeID:       resumeID,
		PermissionMode: chat.ModeAsk,
		Model:          chosen.Model,
		Effort:         chosen.Effort,
		Instructions:   instructions,
		SideChat:       true,

		AutoCompactWindow: a.autoCompactWindow(parentID, adapterID),
	}, host)
	if err != nil {
		if resumeID != "" {
			_ = forker.DiscardChat(cwd, resumeID)
		}
		return nil, err
	}
	side.conn = conn
	return side, nil
}

func (a *App) closeSideChat(parentID string) {
	if parentID == "" {
		return
	}
	a.sideMu.Lock()
	side := a.sideChats[parentID]
	delete(a.sideChats, parentID)
	if st := a.sideStarts[parentID]; st != nil {
		st.cancelled = true
	}
	a.sideMu.Unlock()

	a.abortSideApprovals(parentID)
	if a.chat != nil {
		a.chat.ClearSide(parentID)
	}
	if side != nil {
		a.teardownSideChat(side)
	}
}

func (a *App) closeAllSideChats() {
	a.sideMu.Lock()
	ids := make([]string, 0, len(a.sideChats)+len(a.sideStarts))
	for id := range a.sideChats {
		ids = append(ids, id)
	}
	for id := range a.sideStarts {
		ids = append(ids, id)
	}
	a.sideMu.Unlock()
	for _, id := range ids {
		a.closeSideChat(id)
	}
}

func (a *App) teardownSideChat(side *sideChatSession) {
	a.sideMu.Lock()
	conn := side.conn
	side.conn = nil
	a.sideMu.Unlock()
	if conn != nil {
		conn.Close()
	}
	discard := func() {
		a.sideMu.Lock()
		ids := append([]string(nil), side.resumeIDs...)
		a.sideMu.Unlock()
		for _, id := range ids {
			if id != "" && id != side.parentResumeID {
				_ = side.forker.DiscardChat(side.cwd, id)
			}
		}
	}
	// Discard right away and again once the process actually exits (so a slow
	// shutdown that writes one last line can't leave a stray copy behind).
	discard()
	select {
	case <-side.closed:
	default:
		go func() {
			select {
			case <-side.closed:
			case <-time.After(sideExitWait):
			}
			discard()
		}()
	}
}

func (a *App) abortSideApprovals(parentID string) {
	prefix := sideApprovalPrefix(parentID)
	a.approvalMu.Lock()
	for id, ch := range a.approvals {
		if strings.HasPrefix(id, prefix) {
			close(ch)
			delete(a.approvals, id)
		}
	}
	a.approvalMu.Unlock()
}

// ── sideChatHostBridge ───────────────────────────────────────────────────────

type sideChatHostBridge struct {
	app  *App
	side *sideChatSession
}

func (h *sideChatHostBridge) UpsertItem(item chat.Item) {
	if h.app.chat != nil {
		h.app.chat.UpsertSideItem(h.side.parentID, item)
	}
}

func (h *sideChatHostBridge) SetWorking(working bool) {
	if h.app.chat != nil {
		h.app.chat.SetSideWorking(h.side.parentID, working)
	}
}

func (h *sideChatHostBridge) SetMeta(core.ChatMeta)                    {}
func (h *sideChatHostBridge) SetCommands([]core.ChatCommand)           {}
func (h *sideChatHostBridge) SetContext(int, int)                      {}
func (h *sideChatHostBridge) SetSuggestion(string)                     {}
func (h *sideChatHostBridge) SetBackgroundTasks([]chat.BackgroundTask) {}

func (h *sideChatHostBridge) SetResumeID(id string) {
	h.app.sideMu.Lock()
	h.side.addResumeID(id)
	h.app.sideMu.Unlock()
}

func (h *sideChatHostBridge) RequestApproval(req core.ChatApproval, abort <-chan struct{}) (core.ChatApprovalResponse, error) {
	// Lookups go ahead without asking; anything that writes asks on a card in
	// the side chat itself — except beside a read-only session, where changes
	// aren't allowed at all.
	if req.ReadOnly {
		return core.ChatApprovalResponse{Decision: "allow"}, nil
	}
	if h.app.owners().IsReadOnly(h.side.parentID) {
		return core.ChatApprovalResponse{
			Decision: "deny",
			Message:  "This side chat can only look things up; changes aren’t allowed for this session.",
		}, nil
	}
	parent := h.side.parentID
	return h.app.waitForAnswer(sideApprovalPrefix(parent), h.app.asShown(parent, req), abort,
		func(req chat.Approval) {
			if h.app.chat != nil {
				h.app.chat.AddSideApproval(parent, req)
			}
			h.app.announceSideApproval(parent, req)
		},
		func(req chat.Approval, _ *chat.ApprovalResponse) {
			if h.app.chat != nil {
				h.app.chat.RemoveSideApproval(parent, req.ID)
			}
			h.app.sideApprovalSettled(parent)
		})
}

func (h *sideChatHostBridge) Closed(errMsg string) {
	h.side.markClosed()
	h.app.sideMu.Lock()
	if h.app.sideChats[h.side.parentID] == h.side {
		h.side.conn = nil
	}
	h.app.sideMu.Unlock()
	if errMsg != "" && h.app.chat != nil {
		h.app.chat.FailSideTurn(h.side.parentID, errMsg)
	} else if h.app.chat != nil {
		h.app.chat.SetSideWorking(h.side.parentID, false)
	}
}
