package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/project"
	ptymgr "qterm/internal/pty"
	"qterm/internal/sessionlaunch"
)

func TestBotJobCancelArchiveRestoreTakeOver(t *testing.T) {
	a, _, delivered := newTestBotHarness(t)
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	t.Cleanup(func() { a.pty.CloseAll() })
	updated, err := a.UpdateBot("b1", bots.Input{Name: "Scout 2", Purpose: "Watch", Soul: "Quiet"})
	if err != nil {
		t.Fatal(err)
	}
	if updated.Name != "Scout 2" || updated.Soul != "Quiet" {
		t.Fatalf("update: %+v", updated)
	}
	if err := a.ArchiveBotJob("j1"); err == nil {
		t.Fatal("a job still running can't be archived")
	}
	if err := a.CancelBotJob("j1"); err != nil {
		t.Fatal(err)
	}
	if got := a.BotJobForSession("worker-s1"); got == nil || got.Status != bots.JobCancelled {
		t.Fatalf("cancel: %+v", got)
	}
	delivered.wait(t, "bot-s1", 1)

	if err := a.ArchiveBotJob("j1"); err != nil {
		t.Fatal(err)
	}
	if _, ok := a.sessionMeta("worker-s1"); ok || a.BotJobForSession("worker-s1") != nil {
		t.Fatal("the job's session goes with it")
	}
	if got := a.ListArchivedBotJobs(); len(got) != 1 || got[0].ID != "j1" {
		t.Fatalf("archive %+v", got)
	}

	sid, err := a.RestoreBotJob("j1")
	if err != nil || sid != "worker-s1" {
		t.Fatalf("restore: %q %v", sid, err)
	}
	if meta, ok := a.sessionMeta(sid); !ok || meta.Name != "PR 42" {
		t.Fatalf("its session should be back: %+v", meta)
	}
	if m := a.SessionManager(sid); m == nil || !m.ReadOnly {
		t.Fatalf("and still the bot's: %+v", m)
	}

	if _, err := a.TakeOverBotJob("j1"); err != nil {
		t.Fatal(err)
	}
	meta, _ := a.sessionMeta(sid)
	if a.SessionManager(sid) != nil || meta.ParentSessionID != "" || meta.CreatedBy == "bot" {
		t.Fatalf("a session taken over is the user's: %+v", meta)
	}
}

func TestStopAllBotJobs(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.BotJobs = append(cfg.BotJobs,
			config.BotJobMeta{ID: "j2", BotID: "b1", SessionID: "w2", Status: bots.JobNeedsYou},
			config.BotJobMeta{ID: "j3", BotID: "b1", SessionID: "w3", Status: bots.JobDone})
	})
	if err := a.StopAllBotJobs("b1"); err != nil {
		t.Fatal(err)
	}
	for _, j := range a.ListBotJobs() {
		if bots.LiveJob(j.Status) {
			t.Fatalf("still live: %+v", j)
		}
	}
}

func TestWorkerTurnEnds(t *testing.T) {
	a, _, delivered := newTestBotHarness(t)
	status := func() config.BotJobMeta { return *a.BotJobForSession("worker-s1") }

	// More for it to do is already waiting: not finished.
	a.finishJobTurn(chat.TurnEvent{SessionID: "worker-s1", Reply: "Half way."}, true)
	if status().Status != bots.JobRunning {
		t.Fatalf("job %+v", status())
	}
	// Stopped on an approval, which is the user's, then answered.
	a.workerWaiting("worker-s1", true)
	if j := status(); !bots.WaitingOnUser(j.Status, j.Question) {
		t.Fatalf("job %+v", j)
	}
	a.workerWaiting("worker-s1", false)
	if status().Status != bots.JobRunning {
		t.Fatalf("job %+v", status())
	}
	// A turn that ends without a report is reported by its last reply.
	a.finishJobTurn(chat.TurnEvent{SessionID: "worker-s1", Reply: "All green."}, false)
	if j := status(); j.Status != bots.JobDone || j.Result != "All green." {
		t.Fatalf("job %+v", j)
	}
	got := bots.ParseJobMessage(delivered.wait(t, "bot-s1", 1)[0])
	if got == nil || got.What != bots.JobMessageDone || got.Body != "All green." {
		t.Fatalf("report %+v", got)
	}
}

func TestWorkerThatNeverStartedFailsItsJob(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	a.finishJobTurn(chat.TurnEvent{SessionID: "worker-s1", Failed: "not installed"}, false)
	if j := a.BotJobForSession("worker-s1"); j.Status != bots.JobFailed {
		t.Fatalf("job %+v", j)
	}
}

func TestBotNewsWaitsForTheBotAndTheUser(t *testing.T) {
	a, _, delivered := newTestBotHarness(t)
	if _, err := a.ChatSend("bot-s1", "Look into it", nil); err != nil {
		t.Fatal(err)
	}
	job := *a.BotJobForSession("worker-s1")
	a.tellBotOfJob(job, bots.JobMessageDone, "One.", true)
	a.tellBotOfJob(job, bots.JobMessageDone, "Two.", true)
	time.Sleep(20 * time.Millisecond)
	if n := len(delivered.to("bot-s1")); n != 1 {
		t.Fatalf("%d messages while it was busy", n)
	}
	// Stopped by the user means wait for me.
	a.chat.HoldQueue("bot-s1")
	a.chat.SetWorking("bot-s1", false)
	time.Sleep(20 * time.Millisecond)
	if n := len(delivered.to("bot-s1")); n != 1 {
		t.Fatalf("%d messages after the user stopped it", n)
	}
	if _, err := a.ChatSend("bot-s1", "Carry on", nil); err != nil {
		t.Fatal(err)
	}
	a.chat.SetWorking("bot-s1", false)
	got := delivered.wait(t, "bot-s1", 3)
	if !bots.IsJobNews(got[2]) {
		t.Fatalf("both reports should arrive as one message: %q", got[2])
	}
}

func TestFollowedSessionTellsItsBot(t *testing.T) {
	a, _, delivered := newTestBotHarness(t)
	_, _ = a.updateBotMeta("b1", func(b *config.BotMeta) { b.FollowedSessionIDs = []string{"user-s1"} })
	a.reportToFollowers("user-s1", bots.FollowFinished, "Shipped.")
	got := bots.ParseFollowMessage(delivered.wait(t, "bot-s1", 1)[0])
	if got == nil || got.SessionID != "user-s1" || got.Body != "Shipped." {
		t.Fatalf("follow %+v", got)
	}
	// Its own worker is never news as a session.
	_, _ = a.updateBotMeta("b2", func(b *config.BotMeta) { b.FollowedSessionIDs = []string{"worker-s1"} })
	a.reportToFollowers("worker-s1", bots.FollowFinished, "x")
	time.Sleep(20 * time.Millisecond)
	if n := len(delivered.to("bot-s2")); n != 0 {
		t.Fatalf("%d messages about a managed session", n)
	}
}

func TestStartBotsSettlesTheLastRun(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	t.Cleanup(func() { a.pty.CloseAll() })
	_, _ = a.updateBotMeta("b2", func(b *config.BotMeta) { b.SessionID = "lost" })
	a.startBots()
	if j := a.BotJobForSession("worker-s1"); j.Status != bots.JobFailed || j.Result == "" {
		t.Fatalf("a job cut short by the app closing: %+v", j)
	}
	bot, _ := a.botByID("b2")
	if meta, ok := a.sessionMeta(bot.SessionID); !ok || meta.BotID != "b2" || meta.View != sessionlaunch.ViewChat {
		t.Fatalf("a bot always has a conversation: %+v", bot)
	}
}

func TestDeleteBotTakesItsRecord(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.ArchivedBotJobs = []config.ArchivedBotJobMeta{{BotJobMeta: config.BotJobMeta{ID: "x", BotID: "b1"}}}
	})
	if err := a.DeleteBot("b1"); err != nil {
		t.Fatal(err)
	}
	cfg := a.store.Get()
	if len(cfg.Bots) != 1 || len(cfg.BotJobs) != 0 || len(cfg.ArchivedBotJobs) != 0 {
		t.Fatalf("left behind: %+v", cfg)
	}
	for _, id := range []string{"bot-s1", "worker-s1"} {
		if _, ok := a.sessionMeta(id); ok {
			t.Errorf("session %s stayed", id)
		}
	}
}

// ── worktrees ───────────────────────────────────────────────────────────────

func gitRepo(t *testing.T) string {
	t.Helper()
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	runGit(t, dir, "init", "-q", "-b", "main")
	runGit(t, dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "first")
	return dir
}

func runGit(t *testing.T, dir string, args ...string) {
	t.Helper()
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, out)
	}
}

func TestBotWorktreesHiddenAndSwept(t *testing.T) {
	a, h, _ := newTestBotHarness(t)
	repo := gitRepo(t)
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.Projects[0].Path = repo })
	add := func(name string) string {
		path := filepath.Join(repo, ".worktree", name)
		runGit(t, repo, "worktree", "add", "-q", "-b", name, path)
		return path
	}
	clean, dirty, busy := add("clean"), add("dirty"), add("busy")
	if err := os.WriteFile(filepath.Join(dirty, "work.txt"), []byte("wip"), 0o644); err != nil {
		t.Fatal(err)
	}
	if pid, wt, err := h.dispatchPlace("", busy); err != nil || pid != "p1" || wt != busy {
		t.Fatalf("a worktree says whose it is: %s %s %v", pid, wt, err)
	}
	if _, _, err := h.dispatchPlace("p1", filepath.Join(repo, "nope")); err == nil {
		t.Fatal("not a worktree")
	}
	if pid, _, _ := h.dispatchPlace("", ""); pid != project.HomeID {
		t.Fatalf("no place is Home, got %s", pid)
	}

	a.noteBotWorktree("b1", clean)
	if kept := a.sweepWorktreePaths([]string{clean}); len(kept) != 1 {
		t.Fatal("one just made waits for its job")
	}
	a.worktreeMadeAt.Clear()
	_, _ = a.updateBotMeta("b1", func(b *config.BotMeta) { b.WorktreeIDs = []string{clean, dirty, busy} })
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.BotJobs[0].Cwd = busy })
	if got := len(a.ListGitWorktrees(repo)); got != 1 {
		t.Fatalf("a bot's scratch checkouts are left out, got %d", got)
	}

	a.sweepBotWorktrees("b1")
	bot, _ := a.botByID("b1")
	if fmt.Sprint(bot.WorktreeIDs) != fmt.Sprint([]string{busy}) {
		t.Fatalf("still the bot's: %v", bot.WorktreeIDs)
	}
	if isDir(clean) || !isDir(dirty) || !isDir(busy) {
		t.Fatal("only the clean, unused one goes")
	}
	// The one with work left in it is the user's to deal with now.
	if got := len(a.ListGitWorktrees(repo)); got != 2 {
		t.Fatalf("the uncommitted one should be in view, got %d", got)
	}
}

func TestStoppedWorkerFailsItsJob(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	a.finishJobTurn(chat.TurnEvent{SessionID: "worker-s1", Interrupted: true}, false)
	if j := a.BotJobForSession("worker-s1"); j.Status != bots.JobFailed {
		t.Fatalf("job %+v", j)
	}
}

func TestBotWorkerResumesByItselfAndOrchestratorWorktreeProtected(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	// Even without CreatedBy="bot", a session bound to a bot job waits out usage limits.
	if !a.resumesByItself(config.SessionMeta{ID: "worker-s1"}) {
		t.Fatal("expected bot job worker to resume after limit")
	}
	if a.resumesByItself(config.SessionMeta{ID: "user-s1"}) {
		t.Fatal("ordinary user session should not auto-resume when setting is off")
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Orchestrators = []config.OrchestratorMeta{
			{ID: "o1", Cwd: "/wt/live"},
			{ID: "o2", Cwd: "/wt/archived", ArchivedAt: 100},
		}
	})
	used := a.worktreesInUse()
	if !used["/wt/live"] {
		t.Fatal("non-archived orchestrator worktree must be protected from sweep")
	}
	if used["/wt/archived"] {
		t.Fatal("archived orchestrator worktree should not block sweep")
	}
}
