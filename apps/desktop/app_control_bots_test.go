package main

import (
	"strings"
	"testing"
	"time"

	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/project"
	"qterm/internal/sessionlaunch"
)

func newTestBotHarness(t *testing.T) (*App, *controlHost, *map[string][]string) {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	delivered := map[string][]string{}
	a := &App{
		store:    store,
		projects: project.NewService(store),
		follows:  control.NewFollowRegistry(),
	}
	a.chat = chat.NewManager(nil, func(sid, prompt string, _ chat.Delivery) error {
		delivered[sid] = append(delivered[sid], prompt)
		return nil
	})
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1", Name: "Core", Path: t.TempDir()}}
		cfg.Sessions = []config.SessionMeta{
			{ID: "bot-s1", Name: "Reviewer", ProjectID: project.HomeID, Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat, BotID: "b1"},
			{ID: "bot-s2", Name: "Triage", ProjectID: project.HomeID, Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat, BotID: "b2"},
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
	return a, &controlHost{app: a}, &delivered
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
	msgs := (*delivered)["bot-s1"]
	if len(msgs) != 1 {
		t.Fatalf("expected 1 message to bot, got %d", len(msgs))
	}
	parsed := bots.ParseJobMessage(msgs[0])
	if parsed == nil || parsed.What != bots.JobMessageNeedsYou || parsed.JobID != "j1" {
		t.Fatalf("bad framed ask message: %q", msgs[0])
	}

	// Ending turn after job_ask must NOT clobber needs-you status.
	a.finishJobTurn("worker-s1", "Waiting for your answer.")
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
	if len((*delivered)["worker-s1"]) != 1 || (*delivered)["worker-s1"][0] != "Yes, check migrations." {
		t.Fatalf("worker messages: %#v", (*delivered)["worker-s1"])
	}

	// Worker reports completion via job_report.
	if _, err := control.RunTool(h, "job_report", "worker-s1", map[string]any{"summary": "Looks solid, 1 minor nit.", "status": "done"}); err != nil {
		t.Fatalf("job_report: %v", err)
	}
	if job := a.BotJobForSession("worker-s1"); job == nil || job.Status != bots.JobDone {
		t.Fatalf("job should be done: %+v", job)
	}
	msgs = (*delivered)["bot-s1"]
	if len(msgs) != 2 {
		t.Fatalf("expected 2 messages to bot, got %d", len(msgs))
	}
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
	peerMsgs := (*delivered)["bot-s2"]
	if len(peerMsgs) != 1 {
		t.Fatalf("expected 1 peer msg, got %d", len(peerMsgs))
	}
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
	askedMsgs := (*delivered)["bot-s1"]
	if len(askedMsgs) != 1 {
		t.Fatalf("expected 1 session msg to bot, got %d", len(askedMsgs))
	}
	asked := bots.ParseSessionMessage(askedMsgs[0])
	if asked == nil || asked.FromSessionID != "user-s1" || asked.Body != "Is PR 42 safe?" {
		t.Fatalf("bad session frame: %q", askedMsgs[0])
	}

	if _, err := control.RunTool(h, "bot_answer_session", "bot-s1", map[string]any{"sessionId": "user-s1", "message": "Yes, merge it."}); err != nil {
		t.Fatalf("bot_answer_session: %v", err)
	}
	userMsgs := (*delivered)["user-s1"]
	if len(userMsgs) != 1 {
		t.Fatalf("expected 1 answer to user session, got %d", len(userMsgs))
	}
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
	msgs := (*delivered)["bot-s1"]
	if len(msgs) != 1 {
		t.Fatalf("expected user-cancel notification, got %d", len(msgs))
	}
	parsed := bots.ParseJobMessage(msgs[0])
	if parsed == nil || parsed.What != bots.JobMessageCancelledByUser {
		t.Fatalf("unexpected cancel msg: %q", msgs[0])
	}

	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.BotJobs = append(cfg.BotJobs, config.BotJobMeta{
			ID: "j2", BotID: "b1", Title: "Take me", ProjectID: "p1", SessionID: "worker-s1", Status: bots.JobRunning, CreatedAt: time.Now(),
		})
	})
	if _, err := a.TakeOverBotJob("j2"); err != nil {
		t.Fatal(err)
	}
	msgs = (*delivered)["bot-s1"]
	if len(msgs) != 2 {
		t.Fatalf("expected take-over notification, got %d", len(msgs))
	}
	taken := bots.ParseJobMessage(msgs[1])
	if taken == nil || taken.What != bots.JobMessageTakenOver {
		t.Fatalf("unexpected take-over msg: %q", msgs[1])
	}
}
