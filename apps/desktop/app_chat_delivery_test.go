package main

import (
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/managed"
	"qterm/internal/sessionlaunch"
)

type fakeConn struct {
	listed      []core.ChatModel
	effort      string
	modes       []string
	models      []string
	boosts      []chat.Boosts
	modeErr     error
	onSetModel  func(string)
	mu          sync.Mutex
	sent        []string
	interrupted int
	closed      bool
}

func (c *fakeConn) Send(text string, _ []core.ChatImage, _ bool) {
	c.mu.Lock()
	c.sent = append(c.sent, text)
	c.mu.Unlock()
}
func (c *fakeConn) Interrupt() error {
	c.mu.Lock()
	c.interrupted++
	c.mu.Unlock()
	return nil
}
func (c *fakeConn) SetPermissionMode(mode string) error {
	c.mu.Lock()
	err := c.modeErr
	c.modes = append(c.modes, mode)
	c.mu.Unlock()
	return err
}
func (c *fakeConn) SetBoosts(boosts chat.Boosts) error {
	c.mu.Lock()
	c.boosts = append(c.boosts, boosts)
	c.mu.Unlock()
	return nil
}
func (c *fakeConn) ListModels() ([]core.ChatModel, error)     { return c.listed, nil }
func (c *fakeConn) ListCommands() ([]core.ChatCommand, error) { return nil, nil }
func (c *fakeConn) SetModel(model string) error {
	c.mu.Lock()
	fn := c.onSetModel
	c.models = append(c.models, model)
	c.mu.Unlock()
	if fn != nil {
		fn(model)
	}
	return nil
}
func (c *fakeConn) Close()         { c.mu.Lock(); c.closed = true; c.mu.Unlock() }
func (c *fakeConn) isClosed() bool { c.mu.Lock(); defer c.mu.Unlock(); return c.closed }
func (c *fakeConn) SetEffort(effort string) error {
	c.mu.Lock()
	c.effort = effort
	c.mu.Unlock()
	return nil
}
func (c *fakeConn) toldBoosts() []chat.Boosts {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]chat.Boosts(nil), c.boosts...)
}
func (c *fakeConn) lastMode() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.modes) == 0 {
		return ""
	}
	return c.modes[len(c.modes)-1]
}
func (c *fakeConn) lastEffort() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.effort
}
func (c *fakeConn) messages() []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]string(nil), c.sent...)
}

type fakeProvider struct {
	mu        sync.Mutex
	starts    atomic.Int32
	loads     atomic.Int32
	delay     time.Duration
	conns     map[string]*fakeConn
	opts      map[string]core.ChatStartOptions
	history   []chat.Item
	beforeRet func()
	modes     []string // the ones it can be held to; nil for all
	listed    []core.ChatModel
}

func (p *fakeProvider) PermissionModes() []string { return p.modes }

func (p *fakeProvider) StartChat(opts core.ChatStartOptions, _ core.ChatHost) (core.ChatConnection, error) {
	p.starts.Add(1)
	time.Sleep(p.delay)
	if p.beforeRet != nil {
		p.beforeRet()
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	c := &fakeConn{listed: p.listed}
	p.conns[opts.SessionID] = c
	p.opts[opts.SessionID] = opts
	return c, nil
}

func (p *fakeProvider) LoadChatHistory(string, string) ([]chat.Item, error) {
	p.loads.Add(1)
	time.Sleep(p.delay)
	return append([]chat.Item(nil), p.history...), nil
}

func (p *fakeProvider) conn(id string) *fakeConn {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.conns[id]
}

func newChatTestApp(t *testing.T, sessions ...config.SessionMeta) (*App, *fakeProvider) {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	prov := &fakeProvider{conns: map[string]*fakeConn{}, opts: map[string]core.ChatStartOptions{}}
	a := &App{store: store}
	a.chatProviderFor = func(id string) (core.ChatProvider, bool) {
		if id == "fake" {
			return prov, true
		}
		return nil, false
	}
	a.chat = chat.NewManager(nil, a.deliverChatPrompt)
	a.chat.SetProviderCheck(a.chatRouted)
	a.chat.SetInitialChoices(a.initialChatChoices)
	a.chat.SetNextAgents(a.savedNext, a.handOverTo)
	a.chat.SetTurnObserver(a.onChatTurn)
	_ = store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = append(cfg.Sessions, sessions...)
	})
	return a, prov
}

func chatSession(id string) config.SessionMeta {
	return config.SessionMeta{ID: id, Name: id, Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat, AdapterID: "fake"}
}

func waitFor(t *testing.T, what string, ok func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if ok() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

func TestSubmitPromptRoutesByView(t *testing.T) {
	term := config.SessionMeta{ID: "t1", Name: "t1", Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewCLI, AdapterID: "fake"}
	a, prov := newChatTestApp(t, chatSession("c1"), term)

	if err := a.submitPrompt("c1", "hello agent"); err != nil {
		t.Fatal(err)
	}
	conn := prov.conn("c1")
	if conn == nil || len(conn.messages()) != 1 || conn.messages()[0] != "hello agent" {
		t.Fatalf("chat view should go to the chat connection: %+v", conn)
	}
	items := a.chat.Snapshot("c1").Items
	if len(items) != 1 || items[0].Kind != "user" {
		t.Fatalf("chat timeline should show the message (and no thinking card): %+v", items)
	}

	// Terminal view goes to the PTY (none here), never the chat connection.
	if err := a.submitPrompt("t1", "hello shell"); err == nil || !strings.Contains(err.Error(), "no terminal") {
		t.Fatalf("terminal view should type into the PTY, got %v", err)
	}
	if prov.conn("t1") != nil {
		t.Fatal("terminal view must not open a chat connection")
	}

	if err := a.interruptAgent("c1"); err != nil || conn.interrupted != 1 {
		t.Fatalf("interrupt should reach the chat connection: %v %d", err, conn.interrupted)
	}
}

func TestInternalDeliveryBypassesUserGuard(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("bot"), chatSession("worker"), chatSession("lead"), chatSession("member"))
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Bots = []config.BotMeta{{ID: "b1", Name: "Scout", SessionID: "bot"}}
		cfg.BotJobs = []config.BotJobMeta{{ID: "j1", BotID: "b1", Title: "Lint", SessionID: "worker", Status: bots.JobRunning}}
		cfg.Orchestrators = []config.OrchestratorMeta{{ID: "t1", Title: "Ship", LeadSessionID: "lead"}}
		cfg.OrchestratorMembers = []config.OrchestratorMemberMeta{
			{OrchestratorID: "t1", SessionID: "lead", Role: managed.LeadRoleName, State: "active"},
			{OrchestratorID: "t1", SessionID: "member", Role: "builder", State: "active"},
		}
	})

	if _, err := a.ChatSend("worker", "hi", nil); err == nil || !strings.Contains(err.Error(), managed.Refusal) {
		t.Fatalf("user send to a bot worker should be refused, got %v", err)
	}
	if err := a.ChatInterrupt("worker"); err == nil {
		t.Fatal("user stop on a bot worker should be refused")
	}
	if err := a.submitPrompt("worker", "next step"); err != nil {
		t.Fatalf("the bot's own delivery must not be blocked: %v", err)
	}
	if got := prov.conn("worker").messages(); len(got) != 1 {
		t.Fatalf("worker messages: %v", got)
	}
	opts := prov.opts["worker"]
	if opts.PermissionMode != chat.ModeAuto || !strings.Contains(opts.Instructions, "worker for Scout") {
		t.Fatalf("worker start options: mode=%q instructions=%q", opts.PermissionMode, opts.Instructions)
	}

	if _, err := a.ChatSend("member", "status?", nil); err != nil {
		t.Fatalf("a live team member takes the user's messages: %v", err)
	}
	if err := a.ChatInterrupt("member"); err != nil {
		t.Fatalf("a live team member takes the user's stop: %v", err)
	}
	if !strings.Contains(prov.opts["member"].Instructions, "builder") {
		t.Fatalf("member instructions: %q", prov.opts["member"].Instructions)
	}
}

func TestEnsureACPDedupesConcurrentStarts(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	prov.delay = 50 * time.Millisecond
	var wg sync.WaitGroup
	conns := make([]core.ChatConnection, 8)
	for i := range conns {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			c, err := a.ensureACP("c1")
			if err != nil {
				t.Error(err)
			}
			conns[i] = c
		}(i)
	}
	wg.Wait()
	if n := prov.starts.Load(); n != 1 {
		t.Fatalf("started %d connections, want 1", n)
	}
	for _, c := range conns {
		if c != conns[0] || c == nil {
			t.Fatal("callers should share one connection")
		}
	}
}

func TestCloseDuringStartDropsConnection(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	prov.beforeRet = func() { a.closeACP("c1") }
	if _, err := a.ensureACP("c1"); err == nil {
		t.Fatal("a start closed midway should fail")
	}
	if c := prov.conn("c1"); c == nil || !c.closed {
		t.Fatal("the late connection should be closed")
	}
	if _, ok := a.acpConn("c1"); ok {
		t.Fatal("no connection should be registered")
	}
}

func TestApprovalsLiveInChatState(t *testing.T) {
	a, _ := newChatTestApp(t, chatSession("c1"))
	host := &chatHostBridge{app: a, sessionID: "c1"}
	done := make(chan core.ChatApprovalResponse, 1)
	go func() {
		resp, _ := host.RequestApproval(core.ChatApproval{ID: "p1", ToolName: "Bash", Title: "Run tests"}, make(chan struct{}))
		done <- resp
	}()
	waitFor(t, "approval in state", func() bool { return len(a.GetChatState("c1").Approvals) == 1 })
	if err := a.ChatRespondApproval("c1", "p1", chat.ApprovalResponse{Decision: "allow"}); err != nil {
		t.Fatal(err)
	}
	if resp := <-done; resp.Decision != "allow" {
		t.Fatalf("decision: %+v", resp)
	}
	waitFor(t, "approval cleared", func() bool { return len(a.GetChatState("c1").Approvals) == 0 })

	// Aborted (interrupt) and closed connections drop theirs too.
	abort := make(chan struct{})
	go func() { _, _ = host.RequestApproval(core.ChatApproval{ID: "p2"}, abort) }()
	waitFor(t, "second approval", func() bool { return len(a.GetChatState("c1").Approvals) == 1 })
	close(abort)
	waitFor(t, "aborted approval cleared", func() bool { return len(a.GetChatState("c1").Approvals) == 0 })

	go func() { _, _ = host.RequestApproval(core.ChatApproval{ID: "p3"}, make(chan struct{})) }()
	waitFor(t, "third approval", func() bool { return len(a.GetChatState("c1").Approvals) == 1 })
	a.closeACP("c1")
	waitFor(t, "closed approval cleared", func() bool { return len(a.GetChatState("c1").Approvals) == 0 })
}

func TestRespondApprovalCarriesPlanValuesAndMessage(t *testing.T) {
	a, _ := newChatTestApp(t, chatSession("c1"))
	host := &chatHostBridge{app: a, sessionID: "c1"}
	done := make(chan core.ChatApprovalResponse, 1)
	go func() {
		resp, _ := host.RequestApproval(core.ChatApproval{ID: "plan", Plan: &chat.Plan{Text: "1. a"}}, make(chan struct{}))
		done <- resp
	}()
	waitFor(t, "plan approval", func() bool { return len(a.GetChatState("c1").Approvals) == 1 })
	want := chat.ApprovalResponse{
		Decision: "allow",
		Plan:     "1. b",
		Values:   map[string]any{"n": float64(2)},
		Message:  "note",
	}
	if err := a.ChatRespondApproval("c1", "plan", want); err != nil {
		t.Fatal(err)
	}
	got := <-done
	if got.Decision != "allow" || got.Plan != "1. b" || got.Message != "note" || got.Values["n"] != float64(2) {
		t.Fatalf("response: %+v", got)
	}
	if err := a.ChatRespondApproval("c1", "plan", want); err == nil {
		t.Fatal("answering twice should fail")
	}
}

func TestUserAnswersWhatABotsWorkerIsStoppedOn(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	if err := a.guardChatUser("worker-s1"); err == nil {
		t.Fatal("a worker is the bot's: the user can't message it")
	}
	host := &chatHostBridge{app: a, sessionID: "worker-s1"}
	done := make(chan core.ChatApprovalResponse, 1)
	go func() {
		resp, _ := host.RequestApproval(core.ChatApproval{ID: "run", ToolName: "Bash"}, make(chan struct{}))
		done <- resp
	}()
	waitFor(t, "the worker's approval", func() bool { return len(a.chat.Approvals("worker-s1")) == 1 })
	if err := a.ChatRespondApproval("worker-s1", "run", chat.ApprovalResponse{Decision: "allow"}); err != nil {
		t.Fatal(err)
	}
	if got := <-done; got.Decision != "allow" {
		t.Fatalf("response: %+v", got)
	}
}

func TestHistoryLoadsOnceAheadOfLiveItems(t *testing.T) {
	meta := chatSession("c1")
	meta.AgentSessionID = "agent-123"
	a, prov := newChatTestApp(t, meta)
	prov.delay = 50 * time.Millisecond
	prov.history = []chat.Item{
		{Kind: "user", ID: "h1", Text: "earlier"},
		{Kind: "assistant", ID: "h2", Text: "earlier reply"},
	}
	var wg sync.WaitGroup
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _ = a.GetChatState("c1") }()
	}
	wg.Wait()
	if n := prov.loads.Load(); n != 1 {
		t.Fatalf("loaded history %d times, want 1", n)
	}
	_ = a.chat.Send("c1", "now")
	st := a.GetChatState("c1")
	if len(st.Items) != 3 || st.Items[0].ID != "h1" || st.Items[2].Text != "now" {
		t.Fatalf("items: %+v", st.Items)
	}
	if prov.loads.Load() != 1 {
		t.Fatal("history should not load again")
	}
}

func TestWorkerJobEndsWithItsReply(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("bot"), chatSession("w1"), chatSession("w2"))
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Bots = []config.BotMeta{{ID: "b1", Name: "Scout", SessionID: "bot"}}
		cfg.BotJobs = []config.BotJobMeta{
			{ID: "j1", BotID: "b1", Title: "Lint", SessionID: "w1", Status: bots.JobRunning},
			{ID: "j2", BotID: "b1", Title: "Test", SessionID: "w2", Status: bots.JobRunning},
		}
	})
	if err := a.submitPrompt("w1", "Lint the repo."); err != nil {
		t.Fatal(err)
	}
	a.chat.UpsertItem("w1", chat.Item{Kind: "assistant", ID: "r1", Text: "No lint errors."})
	a.chat.SetWorking("w1", false)

	waitFor(t, "job done", func() bool {
		j := a.BotJobForSession("w1")
		return j != nil && j.Status == bots.JobDone && j.Result == "No lint errors."
	})
	waitFor(t, "bot told", func() bool {
		c := prov.conn("bot")
		if c == nil {
			return false
		}
		for _, m := range c.messages() {
			if strings.HasPrefix(m, "[Job done · Lint") && strings.Contains(m, "No lint errors.") {
				return true
			}
		}
		return false
	})

	a.sessionEnded("w2")
	if j := a.BotJobForSession("w2"); j == nil || j.Status != bots.JobFailed {
		t.Fatalf("closing a worker should fail its job: %+v", j)
	}
}

func TestFollowUpdatesAreRateLimited(t *testing.T) {
	a := &App{}
	now := time.Now()
	for i := 0; i < followUpdatesPerHour; i++ {
		if !a.allowFollowUpdate("b1", now) {
			t.Fatalf("update %d should be allowed", i)
		}
	}
	if a.allowFollowUpdate("b1", now) {
		t.Fatal("update past the hourly cap should be dropped")
	}
	if !a.allowFollowUpdate("b1", now.Add(61*time.Minute)) {
		t.Fatal("cap should reset after an hour")
	}
}

func TestWaitTurnEnd(t *testing.T) {
	a := &App{}
	since := time.Now()
	go func() {
		time.Sleep(20 * time.Millisecond)
		a.recordTurnEnd("s1", turnEnd{at: time.Now(), reply: "done"})
	}()
	reply, err := a.waitTurnEnd("s1", since, time.Second)
	if err != nil || reply != "done" {
		t.Fatalf("reply %q err %v", reply, err)
	}
	go func() {
		time.Sleep(20 * time.Millisecond)
		a.recordTurnEnd("s2", turnEnd{at: time.Now(), closed: true})
	}()
	if _, err := a.waitTurnEnd("s2", time.Now(), time.Second); err == nil {
		t.Fatal("a closed session should end the wait with an error")
	}
}

func TestChatSendWithoutAgentRefusesInsteadOfSticking(t *testing.T) {
	noAgent := config.SessionMeta{
		ID:        "s-no-agent",
		Name:      "no-agent",
		Kind:      sessionlaunch.KindAgent,
		View:      sessionlaunch.ViewChat,
		AdapterID: "",
	}
	a, _ := newChatTestApp(t, noAgent)
	if _, err := a.ChatSend("s-no-agent", "hello", nil); err == nil {
		t.Fatal("expected ChatSend without an agent to return an error")
	}
	snap := a.GetChatState("s-no-agent")
	if snap.Working {
		t.Fatal("session without an agent must never stay stuck in Working state")
	}
	// Even if a session was previously left Working, GetChatState clears it.
	a.chat.SetWorking("s-no-agent", true)
	snap = a.GetChatState("s-no-agent")
	if snap.Working {
		t.Fatal("GetChatState should clear stale Working state on agent-less sessions")
	}
}

// An agent in a chat runs the app's hooks as well, the first of them before its
// connection is up.
func TestHooksOfAStartingChatDontEndItsTurn(t *testing.T) {
	a, _ := newChatTestApp(t, chatSession("c1"))
	var ended []chat.TurnEvent
	a.chat.SetTurnObserver(func(ev chat.TurnEvent) {
		if !ev.Working {
			ended = append(ended, ev)
		}
	})
	a.chat.SetWorking("c1", true)
	for _, state := range []string{"idle", "none", "thinking", "task_complete"} {
		a.observeHarnessIntent("animate", "c1", map[string]any{"state": state})
	}
	if len(ended) > 0 {
		t.Fatalf("a hook ended the turn: %+v", ended)
	}
	if !a.chat.Snapshot("c1").Working {
		t.Fatal("no longer working")
	}
}
