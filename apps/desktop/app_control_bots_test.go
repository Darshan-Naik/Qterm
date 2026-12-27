package main

import (
	"strings"
	"sync"
	"testing"
	"time"

	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/project"
	ptymgr "qterm/internal/pty"
	"qterm/internal/sessionlaunch"
)

// deliveries is what the test harness's agents were sent.
type deliveries struct {
	mu   sync.Mutex
	sent map[string][]string
}

func (d *deliveries) to(sid string) []string {
	d.mu.Lock()
	defer d.mu.Unlock()
	return append([]string(nil), d.sent[sid]...)
}

// wait returns a session's messages once there are n: most reach their agent a
// moment after they were sent.
func (d *deliveries) wait(t *testing.T, sid string, n int) []string {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for {
		if got := d.to(sid); len(got) >= n || time.Now().After(deadline) {
			if len(got) != n {
				t.Fatalf("%s got %d messages, want %d: %q", sid, len(got), n, got)
			}
			return got
		}
		time.Sleep(2 * time.Millisecond)
	}
}

func newTestBotHarness(t *testing.T) (*App, *controlHost, *deliveries) {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	delivered := &deliveries{sent: map[string][]string{}}
	a := &App{
		store:        store,
		projects:     project.NewService(store),
		follows:      control.NewFollowRegistry(),
		botMailDelay: time.Millisecond,
	}
	t.Cleanup(func() { a.mailroom().Close() })
	a.chat = chat.NewManager(nil, func(sid, prompt string, _ chat.Delivery) error {
		delivered.mu.Lock()
		defer delivered.mu.Unlock()
		delivered.sent[sid] = append(delivered.sent[sid], prompt)
		return nil
	})
	a.chat.SetTurnObserver(a.onChatTurn)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1", Name: "Core", Path: t.TempDir()}}
		cfg.Sessions = []config.SessionMeta{
			{ID: "bot-s1", Name: "Reviewer", ProjectID: project.HomeID, Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat, BotID: "b1", AdapterID: "claude"},
			{ID: "bot-s2", Name: "Triage", ProjectID: project.HomeID, Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat, BotID: "b2", AdapterID: "claude"},
			{ID: "worker-s1", Name: "PR 42", ProjectID: "p1", Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat, ParentSessionID: "bot-s1", CreatedBy: "bot"},
			{ID: "user-s1", Name: "Auth work", ProjectID: "p1", Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat},
		}
		cfg.Bots = []config.BotMeta{
			{ID: "b1", Name: "Reviewer", Purpose: "Reviews PRs", AdapterID: "claude", SessionID: "bot-s1", CreatedAt: time.Now()},
			{ID: "b2", Name: "Triage", Purpose: "Triages bugs", AdapterID: "claude", SessionID: "bot-s2", CreatedAt: time.Now()},
		}
		cfg.BotJobs = []config.BotJobMeta{
			{ID: "j1", BotID: "b1", Title: "PR 42", Brief: "Review PR 42", ProjectID: "p1", SessionID: "worker-s1", Status: bots.JobRunning, CreatedAt: time.Now()},
		}
	})
	return a, &controlHost{app: a}, delivered
}

func TestBotWorkerJobLifecycleTools(t *testing.T) {
	a, h, delivered := newTestBotHarness(t)

	// Worker asks bot a question via job_ask.
	if _, err := control.RunTool(h, "job_ask", "worker-s1", map[string]any{"question": "Should I check migrations too?"}); err != nil {
		t.Fatalf("job_ask: %v", err)
	}
	job := a.BotJobForSession("worker-s1")
	if job == nil || job.Status != bots.JobNeedsYou || job.Question != "Should I check migrations too?" {
		t.Fatalf("unexpected job after job_ask: %+v", job)
	}
	msgs := delivered.wait(t, "bot-s1", 1)
	parsed := bots.ParseJobMessage(msgs[0])
	if parsed == nil || parsed.What != bots.JobMessageNeedsYou || parsed.JobID != "j1" {
		t.Fatalf("bad framed ask message: %q", msgs[0])
	}

	// Ending turn after job_ask must NOT clobber needs-you status.
	a.finishJobTurn(chat.TurnEvent{SessionID: "worker-s1", Reply: "Waiting for your answer."}, false)
	if job := a.BotJobForSession("worker-s1"); job == nil || job.Status != bots.JobNeedsYou {
		t.Fatalf("finishJobTurn overwrote needs-you: %+v", job)
	}

	// Bot replies to worker via bot_message_job.
	if _, err := control.RunTool(h, "bot_message_job", "bot-s1", map[string]any{"jobId": "j1", "message": "Yes, check migrations."}); err != nil {
		t.Fatalf("bot_message_job: %v", err)
	}
	if job := a.BotJobForSession("worker-s1"); job == nil || job.Status != bots.JobRunning || job.Question != "" {
		t.Fatalf("job should resume running: %+v", job)
	}
	if got := delivered.wait(t, "worker-s1", 1); got[0] != "Yes, check migrations." {
		t.Fatalf("worker messages: %#v", got)
	}

	// Worker reports completion via job_report.
	if _, err := control.RunTool(h, "job_report", "worker-s1", map[string]any{"summary": "Looks solid, 1 minor nit.", "status": "done"}); err != nil {
		t.Fatalf("job_report: %v", err)
	}
	if job := a.BotJobForSession("worker-s1"); job == nil || job.Status != bots.JobDone {
		t.Fatalf("job should be done: %+v", job)
	}
	time.Sleep(20 * time.Millisecond)
	if n := len(delivered.to("bot-s1")); n != 1 {
		t.Fatalf("the bot is still on its turn: it has %d messages", n)
	}
	a.chat.SetWorking("bot-s1", false)
	msgs = delivered.wait(t, "bot-s1", 2)
	report := bots.ParseJobMessage(msgs[1])
	if report == nil || report.What != bots.JobMessageDone || !strings.Contains(report.Body, "Looks solid") {
		t.Fatalf("bad framed report: %q", msgs[1])
	}

	// Double report is refused.
	if _, err := control.RunTool(h, "job_report", "worker-s1", map[string]any{"summary": "again"}); err == nil {
		t.Fatal("expected refusal on ended job")
	}

	// bot_jobs live filter excludes ended jobs.
	out, err := control.RunTool(h, "bot_jobs", "bot-s1", map[string]any{"live": true})
	if err != nil {
		t.Fatalf("bot_jobs: %v", err)
	}
	m := out.(map[string]any)
	if jobs := m["jobs"].([]map[string]any); len(jobs) != 0 {
		t.Fatalf("expected 0 live jobs, got %d", len(jobs))
	}
}

func TestBotTellRosterAndAskSession(t *testing.T) {
	_, h, delivered := newTestBotHarness(t)

	// Roster excludes self.
	rosterOut, err := control.RunTool(h, "bot_roster", "bot-s1", nil)
	if err != nil {
		t.Fatal(err)
	}
	roster := rosterOut.(map[string]any)["bots"].([]map[string]any)
	if len(roster) != 1 || roster[0]["name"] != "Triage" {
		t.Fatalf("roster: %#v", roster)
	}

	// Bot tells peer by name (case-insensitive) -> framed [From bot ...].
	if _, err := control.RunTool(h, "bot_tell", "bot-s1", map[string]any{"to": []any{"triage"}, "message": "Check issue #99"}); err != nil {
		t.Fatalf("bot_tell: %v", err)
	}
	peerMsgs := delivered.wait(t, "bot-s2", 1)
	peer := bots.ParsePeerMessage(peerMsgs[0])
	if peer == nil || peer.FromName != "Reviewer" || peer.FromBotID != "b1" || peer.Body != "Check issue #99" {
		t.Fatalf("bad peer frame: %q", peerMsgs[0])
	}

	// Bot cannot answer a session that hasn't asked it yet.
	if _, err := control.RunTool(h, "bot_answer_session", "bot-s1", map[string]any{"sessionId": "user-s1", "message": "hi"}); err == nil {
		t.Fatal("expected refusal answering unprompted session")
	}

	// Ordinary session calls ask_bot -> framed [From session ...], then bot answers via bot_answer_session.
	if _, err := control.RunTool(h, "ask_bot", "user-s1", map[string]any{"bot": "Reviewer", "message": "Is PR 42 safe?"}); err != nil {
		t.Fatalf("ask_bot: %v", err)
	}
	askedMsgs := delivered.wait(t, "bot-s1", 1)
	asked := bots.ParseSessionMessage(askedMsgs[0])
	if asked == nil || asked.FromSessionID != "user-s1" || asked.Body != "Is PR 42 safe?" {
		t.Fatalf("bad session frame: %q", askedMsgs[0])
	}

	if _, err := control.RunTool(h, "bot_answer_session", "bot-s1", map[string]any{"sessionId": "user-s1", "message": "Yes, merge it."}); err != nil {
		t.Fatalf("bot_answer_session: %v", err)
	}
	userMsgs := delivered.wait(t, "user-s1", 1)
	ans := bots.ParsePeerMessage(userMsgs[0])
	if ans == nil || ans.FromName != "Reviewer" || ans.Body != "Yes, merge it." {
		t.Fatalf("bad answer frame: %q", userMsgs[0])
	}
}

func TestBotMemoryNotesFollowAndExpress(t *testing.T) {
	_, h, _ := newTestBotHarness(t)

	// Remember + read + write memory.
	if _, err := control.RunTool(h, "bot_remember", "bot-s1", map[string]any{"note": "Always run pnpm typecheck"}); err != nil {
		t.Fatal(err)
	}
	memOut, err := control.RunTool(h, "bot_read_memory", "bot-s1", nil)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(memOut.(map[string]any)["memory"].(string), "Always run pnpm typecheck") {
		t.Fatalf("memory missing line: %#v", memOut)
	}
	if _, err := control.RunTool(h, "bot_write_memory", "bot-s1", map[string]any{"content": "# Clean\n- Keep concise"}); err != nil {
		t.Fatal(err)
	}

	// Notes save / read / delete.
	if _, err := control.RunTool(h, "bot_save_note", "bot-s1", map[string]any{"name": "checklist", "content": "# Checklist\n- Tests"}); err != nil {
		t.Fatal(err)
	}
	noteOut, err := control.RunTool(h, "bot_read_memory", "bot-s1", map[string]any{"note": "checklist"})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(noteOut.(map[string]any)["content"].(string), "Tests") {
		t.Fatalf("note read: %#v", noteOut)
	}
	if _, err := control.RunTool(h, "bot_delete_note", "bot-s1", map[string]any{"name": "checklist"}); err != nil {
		t.Fatal(err)
	}

	// Follow / sessions / unfollow.
	if _, err := control.RunTool(h, "bot_follow_session", "bot-s1", map[string]any{"sessionId": "user-s1"}); err != nil {
		t.Fatal(err)
	}
	sessOut, err := control.RunTool(h, "bot_sessions", "bot-s1", nil)
	if err != nil {
		t.Fatal(err)
	}
	following := sessOut.(map[string]any)["following"].([]map[string]any)
	if len(following) != 1 || following[0]["sessionId"] != "user-s1" || following[0]["projectName"] != "Core" {
		t.Fatalf("bot_sessions: %#v", following)
	}
	if _, err := control.RunTool(h, "bot_unfollow_session", "bot-s1", map[string]any{"sessionId": "user-s1"}); err != nil {
		t.Fatal(err)
	}

	// Express mood + clear to neutral.
	if _, err := control.RunTool(h, "bot_express", "bot-s1", map[string]any{"mood": "proud", "seconds": float64(30)}); err != nil {
		t.Fatal(err)
	}
	if _, err := control.RunTool(h, "bot_express", "bot-s1", map[string]any{"mood": "neutral"}); err != nil {
		t.Fatal(err)
	}
	if _, err := control.RunTool(h, "bot_express", "bot-s1", map[string]any{"mood": "angry"}); err == nil {
		t.Fatal("expected error for unknown mood")
	}
}

func TestUserCancelAndTakeOverNotifyBot(t *testing.T) {
	a, _, delivered := newTestBotHarness(t)
	if err := a.CancelBotJob("j1"); err != nil {
		t.Fatal(err)
	}
	msgs := delivered.wait(t, "bot-s1", 1)
	a.chat.SetWorking("bot-s1", false)
	parsed := bots.ParseJobMessage(msgs[0])
	if parsed == nil || parsed.What != bots.JobMessageCancelledByUser {
		t.Fatalf("unexpected cancel msg: %q", msgs[0])
	}
	a.chat.SetWorking("bot-s1", false)

	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.BotJobs = append(cfg.BotJobs, config.BotJobMeta{
			ID: "j2", BotID: "b1", Title: "Take me", ProjectID: "p1", SessionID: "worker-s1", Status: bots.JobRunning, CreatedAt: time.Now(),
		})
	})
	if _, err := a.TakeOverBotJob("j2"); err != nil {
		t.Fatal(err)
	}
	msgs = delivered.wait(t, "bot-s1", 2)
	taken := bots.ParseJobMessage(msgs[1])
	if taken == nil || taken.What != bots.JobMessageTakenOver {
		t.Fatalf("unexpected take-over msg: %q", msgs[1])
	}
}

func TestCreateAndUpdateBotTools(t *testing.T) {
	a, h, _ := newTestBotHarness(t)
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	t.Cleanup(func() { a.pty.CloseAll() })

	// Ordinary session creates a bot.
	res, err := control.RunTool(h, "create_bot", "user-s1", map[string]any{
		"name":       "Deployer",
		"purpose":    "Checks release readiness",
		"soul":       "You verify releases and checklists.",
		"showBubble": false,
	})
	if err != nil {
		t.Fatalf("create_bot: %v", err)
	}
	m := res.(map[string]any)
	if m["ok"] != true || m["name"] != "Deployer" || m["purpose"] != "Checks release readiness" {
		t.Fatalf("unexpected create_bot result: %#v", m)
	}

	// Update by name (partial update keeps soul & adapterId).
	upd, err := control.RunTool(h, "update_bot", "user-s1", map[string]any{
		"bot":     "deployer",
		"purpose": "Verifies staging and production releases",
	})
	if err != nil {
		t.Fatalf("update_bot: %v", err)
	}
	um := upd.(map[string]any)
	if um["ok"] != true || um["name"] != "Deployer" || um["purpose"] != "Verifies staging and production releases" {
		t.Fatalf("unexpected update_bot result: %#v", um)
	}
	var saved config.BotMeta
	for _, b := range a.ListBots() {
		if b.ID == um["botId"] {
			saved = b
		}
	}
	if saved.Soul != "You verify releases and checklists." {
		t.Fatalf("partial update_bot clobbered soul: %q", saved.Soul)
	}

	// A bot can make another bot.
	if _, err := control.RunTool(h, "create_bot", "bot-s1", map[string]any{
		"name": "X", "purpose": "Y", "soul": "Z",
	}); err != nil {
		t.Fatalf("expected bot to be allowed create_bot: %v", err)
	}
}

func TestUpdatePlanAndWrapUpTools(t *testing.T) {
	a, h, _ := newTestBotHarness(t)

	out, err := control.RunTool(h, "update_plan", "user-s1", map[string]any{
		"items": []any{
			map[string]any{"content": "Audit tools", "status": "in_progress"},
			map[string]any{"content": "Add missing handlers", "status": "pending"},
		},
	})
	if err != nil {
		t.Fatalf("update_plan set: %v", err)
	}
	if !strings.Contains(out.(string), "2 steps") {
		t.Fatalf("unexpected plan reply: %v", out)
	}
	snap := a.chat.Snapshot("user-s1")
	if len(snap.Items) != 1 || snap.Items[0].Kind != "plan" || len(snap.Items[0].Steps) != 2 {
		t.Fatalf("expected plan item in chat snapshot, got %+v", snap.Items)
	}

	out, err = control.RunTool(h, "update_plan", "user-s1", map[string]any{"advance": true})
	if err != nil {
		t.Fatalf("update_plan advance: %v", err)
	}
	if !strings.Contains(out.(string), "1 of 2 done") || !strings.Contains(out.(string), "Add missing handlers") {
		t.Fatalf("unexpected advance reply: %v", out)
	}
	snap = a.chat.Snapshot("user-s1")
	if snap.Items[0].Steps[0].Status != "completed" || snap.Items[0].Steps[1].Status != "in_progress" {
		t.Fatalf("unexpected advanced steps: %+v", snap.Items[0].Steps)
	}

	wrapOut, err := control.RunTool(h, "wrap_up", "user-s1", map[string]any{
		"recap": "All handlers are ready and tested.",
		"ask":   "Should I ship this build now?",
		"actions": []any{
			map[string]any{"label": "Ship it"},
			map[string]any{"label": "Hold off"},
		},
	})
	if err != nil {
		t.Fatalf("wrap_up: %v", err)
	}
	if !strings.Contains(wrapOut.(string), "next-step box") {
		t.Fatalf("unexpected wrap_up reply: %v", wrapOut)
	}
	snap = a.chat.Snapshot("user-s1")
	var nextItem *chat.Item
	for i := range snap.Items {
		if snap.Items[i].Kind == "nextstep" {
			nextItem = &snap.Items[i]
		}
	}
	if nextItem == nil || nextItem.Summary != "All handlers are ready and tested." || nextItem.Text != "Should I ship this build now?" || len(nextItem.Actions) != 2 {
		t.Fatalf("unexpected nextstep item: %+v", nextItem)
	}
}
