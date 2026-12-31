package main

import (
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/config"
	ptymgr "qterm/internal/pty"
)

type fakeForkProvider struct {
	mu          sync.Mutex
	historyByID map[string][]chat.Item
	forkCalls   []core.ChatForkOptions
	discarded   []string
	nextFork    int
	conns       map[string]*fakeConn
	hosts       map[string]core.ChatHost
	opts        map[string]core.ChatStartOptions
}

func newFakeForkProvider() *fakeForkProvider {
	return &fakeForkProvider{
		historyByID: map[string][]chat.Item{},
		conns:       map[string]*fakeConn{},
		hosts:       map[string]core.ChatHost{},
		opts:        map[string]core.ChatStartOptions{},
	}
}

func (p *fakeForkProvider) StartChat(opts core.ChatStartOptions, host core.ChatHost) (core.ChatConnection, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	c := &fakeConn{}
	p.conns[opts.SessionID] = c
	p.hosts[opts.SessionID] = host
	p.opts[opts.SessionID] = opts
	return c, nil
}

func (p *fakeForkProvider) LoadChatHistory(_, resumeID string) ([]chat.Item, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return append([]chat.Item(nil), p.historyByID[resumeID]...), nil
}

func (p *fakeForkProvider) ForkChat(opts core.ChatForkOptions) (string, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.forkCalls = append(p.forkCalls, opts)
	items := p.historyByID[opts.ResumeID]
	if opts.BeforeUUID != "" || opts.BeforeText != "" {
		cut := -1
		for i, it := range items {
			if it.Kind != "user" {
				continue
			}
			if opts.BeforeUUID != "" && it.UUID == opts.BeforeUUID {
				cut = i
				break
			}
			if opts.BeforeText != "" && strings.Contains(it.Text, opts.BeforeText) {
				cut = i
			}
		}
		if cut < 0 {
			return "", fmt.Errorf("message not found")
		}
		if cut == 0 {
			return "", nil
		}
		items = append([]chat.Item(nil), items[:cut]...)
	} else {
		items = append([]chat.Item(nil), items...)
	}
	p.nextFork++
	id := fmt.Sprintf("fork-%d", p.nextFork)
	p.historyByID[id] = items
	return id, nil
}

func (p *fakeForkProvider) DiscardChat(_, resumeID string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.discarded = append(p.discarded, resumeID)
	delete(p.historyByID, resumeID)
	return nil
}

func newBranchTestApp(t *testing.T, sessions ...config.SessionMeta) (*App, *fakeForkProvider) {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	prov := newFakeForkProvider()
	a := &App{store: store}
	a.chatProviderFor = func(id string) (core.ChatProvider, bool) {
		if id == "fake" {
			return prov, true
		}
		return nil, false
	}
	a.chat = chat.NewManager(nil, a.deliverChatPrompt)
	a.chat.SetProviderCheck(a.chatRouted)
	a.chat.SetTurnObserver(a.onChatTurn)
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = append(cfg.Sessions, sessions...)
	})
	return a, prov
}

func TestChatRewindUndoAndFinaliseOnSend(t *testing.T) {
	s := chatSession("s1")
	s.AgentSessionID = "orig"
	a, prov := newBranchTestApp(t, s)
	prov.historyByID["orig"] = []chat.Item{
		{Kind: "user", ID: "u1", UUID: "uuid-1", Text: "first prompt"},
		{Kind: "assistant", ID: "a1", Text: "first reply"},
		{Kind: "user", ID: "u2", UUID: "uuid-2", Text: "second prompt"},
		{Kind: "assistant", ID: "a2", Text: "second reply"},
	}

	st := a.GetChatState("s1")
	if len(st.Items) != 4 || st.CanUndoRewind {
		t.Fatalf("initial state = %+v", st)
	}

	// Refused while agent is working.
	a.chat.SetWorking("s1", true)
	if _, err := a.ChatRewindTo("s1", "u2"); err == nil {
		t.Fatal("rewind must be refused while working")
	}
	a.chat.SetWorking("s1", false)

	// Rewind to before second prompt.
	res, err := a.ChatRewindTo("s1", "u2")
	if err != nil {
		t.Fatalf("ChatRewindTo: %v", err)
	}
	if res.Text != "second prompt" {
		t.Fatalf("rewound text = %q, want second prompt", res.Text)
	}
	st = a.chat.Snapshot("s1")
	if len(st.Items) != 2 || !st.CanUndoRewind {
		t.Fatalf("after rewind state = %+v", st)
	}
	meta, _ := a.sessionMeta("s1")
	if meta.AgentSessionID != "fork-1" || len(meta.RewoundFrom) != 1 || meta.RewoundFrom[0] != "orig" {
		t.Fatalf("session meta after rewind = %+v", meta)
	}

	// Undo restores the original transcript and items.
	if err := a.ChatUndoRewind("s1"); err != nil {
		t.Fatalf("ChatUndoRewind: %v", err)
	}
	st = a.chat.Snapshot("s1")
	if len(st.Items) != 4 || st.CanUndoRewind {
		t.Fatalf("after undo state = %+v", st)
	}
	meta, _ = a.sessionMeta("s1")
	if meta.AgentSessionID != "orig" || len(meta.RewoundFrom) != 0 {
		t.Fatalf("session meta after undo = %+v", meta)
	}

	// Rewind to before the first prompt yields an empty conversation.
	res, err = a.ChatRewindTo("s1", "u1")
	if err != nil {
		t.Fatalf("rewind first: %v", err)
	}
	if res.Text != "first prompt" {
		t.Fatalf("first rewound text = %q", res.Text)
	}
	st = a.chat.Snapshot("s1")
	if len(st.Items) != 0 || !st.CanUndoRewind {
		t.Fatalf("after first-message rewind = %+v", st)
	}

	// Sending a new prompt makes the rewind final.
	if _, err := a.ChatSend("s1", "fresh start", nil); err != nil {
		t.Fatalf("ChatSend: %v", err)
	}
	if a.chat.Snapshot("s1").CanUndoRewind {
		t.Fatal("CanUndoRewind should clear after sending")
	}
	a.chat.SetWorking("s1", false)
	if err := a.ChatUndoRewind("s1"); err == nil {
		t.Fatal("undo should fail after send finalised rewind")
	}
}

func TestForkSessionFromMessage(t *testing.T) {
	cwd := t.TempDir()
	s := chatSession("s1")
	s.Name = "Feature"
	s.Cwd = cwd
	s.AgentSessionID = "orig"
	a, prov := newBranchTestApp(t, s)
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	defer a.pty.CloseAll()

	prov.historyByID["orig"] = []chat.Item{
		{Kind: "user", ID: "u1", UUID: "uuid-1", Text: "one"},
		{Kind: "assistant", ID: "a1", Text: "r1"},
		{Kind: "user", ID: "u2", UUID: "uuid-2", Text: "two"},
		{Kind: "assistant", ID: "a2", Text: "r2"},
	}
	_ = a.GetChatState("s1")
	a.chat.SyncMeta("s1", chat.ModeAcceptEdits, "opus", "high")

	dto, err := a.ForkSessionFrom("s1", "u2")
	if err != nil {
		t.Fatalf("ForkSessionFrom: %v", err)
	}
	if dto.ID == "" || dto.ID == "s1" || !strings.Contains(dto.Name, "fork") {
		t.Fatalf("forked dto = %+v", dto)
	}
	forkMeta, ok := a.sessionMeta(dto.ID)
	if !ok || forkMeta.AgentSessionID != "fork-1" {
		t.Fatalf("forked meta = %+v", forkMeta)
	}
	forkState := a.GetChatState(dto.ID)
	if len(forkState.Items) != 2 || forkState.Model != "opus" || forkState.Effort != "high" || forkState.PermissionMode != chat.ModeAcceptEdits {
		t.Fatalf("forked chat state = %+v", forkState)
	}
}

func TestSideChatForksApprovesAndDiscardsOnClose(t *testing.T) {
	s := chatSession("s1")
	s.Cwd = t.TempDir()
	s.AgentSessionID = "orig"
	a, prov := newBranchTestApp(t, s)
	prov.historyByID["orig"] = []chat.Item{
		{Kind: "user", ID: "u1", UUID: "uuid-1", Text: "build auth"},
		{Kind: "assistant", ID: "a1", Text: "done"},
	}
	_ = a.GetChatState("s1")
	a.chat.SyncMeta("s1", chat.ModeFullAccess, "sonnet", "medium")

	if err := a.ChatSideSend("s1", "where is token validated?"); err != nil {
		t.Fatalf("ChatSideSend: %v", err)
	}

	sideID := sideSessionID("s1")
	prov.mu.Lock()
	sideConn := prov.conns[sideID]
	sideHost := prov.hosts[sideID]
	sideOpts := prov.opts[sideID]
	prov.mu.Unlock()
	if sideConn == nil || sideHost == nil {
		t.Fatal("side connection did not start")
	}
	if !sideOpts.SideChat || sideOpts.PermissionMode != chat.ModeAsk || sideOpts.ResumeID != "fork-1" {
		t.Fatalf("side start opts = %+v", sideOpts)
	}
	if sideOpts.Model != "sonnet" || sideOpts.Effort != "medium" {
		t.Fatalf("side did not inherit model/effort: %+v", sideOpts)
	}
	if msgs := sideConn.messages(); len(msgs) != 1 || msgs[0] != sideChatReminder+"where is token validated?" {
		t.Fatalf("side sent = %v", msgs)
	}
	// Main session's conversation id is untouched.
	meta, _ := a.sessionMeta("s1")
	if meta.AgentSessionID != "orig" {
		t.Fatalf("main AgentSessionID changed to %q", meta.AgentSessionID)
	}
	// Side chat reporting a new resume id must not touch main session meta either.
	sideHost.SetResumeID("side-runtime-id")
	meta, _ = a.sessionMeta("s1")
	if meta.AgentSessionID != "orig" {
		t.Fatalf("side SetResumeID leaked into main session: %q", meta.AgentSessionID)
	}

	// Read-only approvals are auto-allowed.
	resp, err := sideHost.RequestApproval(core.ChatApproval{ID: "ro-1", ToolName: "Read", ReadOnly: true}, make(chan struct{}))
	if err != nil || resp.Decision != "allow" {
		t.Fatalf("read-only approval = %+v, %v", resp, err)
	}

	// Mutating approvals wait for ChatSideRespondApproval.
	done := make(chan core.ChatApprovalResponse, 1)
	go func() {
		r, err := sideHost.RequestApproval(core.ChatApproval{ID: "wr-1", ToolName: "Edit", Title: "Edit auth.go"}, make(chan struct{}))
		if err == nil {
			done <- r
		}
	}()
	waitFor(t, "side approval listed", func() bool {
		return len(a.GetChatSideState("s1").Approvals) == 1
	})
	if err := a.ChatSideRespondApproval("s1", "wr-1", chat.ApprovalResponse{Decision: "allow"}); err != nil {
		t.Fatalf("ChatSideRespondApproval: %v", err)
	}
	select {
	case r := <-done:
		if r.Decision != "allow" {
			t.Fatalf("approval response = %+v", r)
		}
	case <-time.After(time.Second):
		t.Fatal("approval did not settle")
	}

	// Interrupting the side chat interrupts only the side connection.
	if err := a.ChatSideInterrupt("s1"); err != nil {
		t.Fatalf("ChatSideInterrupt: %v", err)
	}
	sideConn.mu.Lock()
	interrupted := sideConn.interrupted
	sideConn.mu.Unlock()
	if interrupted != 1 {
		t.Fatalf("side interrupted = %d, want 1", interrupted)
	}

	// Closing the side chat closes the conn, clears the side timeline, and discards temp transcripts.
	if err := a.ChatSideClose("s1"); err != nil {
		t.Fatalf("ChatSideClose: %v", err)
	}
	sideConn.mu.Lock()
	closed := sideConn.closed
	sideConn.mu.Unlock()
	if !closed {
		t.Fatal("side conn was not closed")
	}
	if len(a.GetChatSideState("s1").Items) != 0 {
		t.Fatal("side timeline was not cleared")
	}
	prov.mu.Lock()
	discarded := append([]string(nil), prov.discarded...)
	prov.mu.Unlock()
	if len(discarded) < 2 || discarded[0] != "fork-1" || discarded[1] != "side-runtime-id" {
		t.Fatalf("discarded = %v, want fork-1 and side-runtime-id", discarded)
	}
}

func TestSideChatDeniesWritesOnReadOnlyManagedSession(t *testing.T) {
	s := chatSession("worker")
	s.AgentSessionID = "orig"
	a, prov := newBranchTestApp(t, s)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Bots = []config.BotMeta{{ID: "b1", Name: "Scout", SessionID: "bot"}}
		cfg.BotJobs = []config.BotJobMeta{{ID: "j1", BotID: "b1", SessionID: "worker", Status: "running", CreatedAt: time.Now()}}
	})

	if err := a.ChatSideSend("worker", "what did you change?"); err != nil {
		t.Fatalf("ChatSideSend on read-only worker: %v", err)
	}
	prov.mu.Lock()
	sideHost := prov.hosts[sideSessionID("worker")]
	prov.mu.Unlock()

	resp, err := sideHost.RequestApproval(core.ChatApproval{ID: "wr-1", ToolName: "Bash", ReadOnly: false}, make(chan struct{}))
	if err != nil || resp.Decision != "deny" {
		t.Fatalf("expected deny on read-only managed session, got %+v, %v", resp, err)
	}
	_ = a.ChatSideClose("worker")
}
