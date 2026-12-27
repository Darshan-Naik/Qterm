package main

import (
	"testing"
	"time"

	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
)

func limitApp(t *testing.T, sessions ...config.SessionMeta) (*App, *fakeProvider) {
	t.Helper()
	a, prov := newChatTestApp(t, sessions...)
	a.chat.SetLimitKeeper(a.limitKeeper())
	trackActivity(a)
	return a, prov
}

// runOut has a session's turn end on its usage limit.
func runOut(a *App, id string, limit *chat.UsageLimit) {
	a.chat.UpsertItem(id, chat.Item{Kind: "notice", ID: "limit", Tone: "error", Text: "You've hit your usage limit.", Limit: limit})
	a.chat.SetWorking(id, false)
}

func resumeOf(a *App, id string) *config.LimitResume {
	meta, _ := a.sessionMeta(id)
	return meta.LimitResume
}

func TestWhatAnAgentStartedWaitsOutALimit(t *testing.T) {
	started := chatSession("s1")
	started.CreatedBy = createdByAgent
	a, prov := limitApp(t, started, chatSession("mine"))
	reset := time.Now().Add(time.Hour).UnixMilli()
	asked := 0
	a.askLimitReset = func(string) int64 { asked++; return reset }
	told := make(chan bool, 4)
	a.onTurnFailure(func(_ string, f chat.Failure, waits bool) {
		if f.Kind != chat.FailureLimit || f.ResetsAt != reset {
			t.Errorf("told %+v", f)
		}
		told <- waits
	})

	_ = a.submitPrompt("s1", "build it")
	runOut(a, "s1", nil)
	if waits := <-told; !waits || resumeOf(a, "s1") == nil || resumeOf(a, "s1").At != reset {
		t.Fatalf("waits %v, on the session %+v", waits, resumeOf(a, "s1"))
	}
	if a.health().Problem(a.workAgent("fake")) == "" {
		t.Fatal("nobody else should be given that agent meanwhile")
	}

	// The user's own is theirs to say.
	_, _ = a.ChatSend("mine", "hello", nil)
	runOut(a, "mine", &chat.UsageLimit{ResetsAt: reset})
	if waits := <-told; waits || resumeOf(a, "mine") != nil || asked != 1 {
		t.Fatalf("waits %v, asked %d", waits, asked)
	}
	if err := a.ChatSetAutoContinue("mine", "limit", true); err != nil || resumeOf(a, "mine") == nil {
		t.Fatalf("until they say so: %v", err)
	}

	// Not due before its time; then one getting through lets the other go too.
	if due := a.limitsDue(time.Now()); len(due) != 0 {
		t.Fatalf("due %v", due)
	}
	if err := a.ChatResumeNow("s1"); err != nil {
		t.Fatal(err)
	}
	if got := prov.conn("s1").messages(); len(got) != 2 || got[1] != "build it" || resumeOf(a, "s1") != nil {
		t.Fatalf("sent %q, waits %+v", got, resumeOf(a, "s1"))
	}
	a.chat.SetWorking("s1", false)
	if due := a.limitsDue(time.Now()); len(due) != 1 || due[0] != "mine" {
		t.Fatalf("due %v", due)
	}
	if a.health().Problem(a.workAgent("fake")) != "" {
		t.Fatal("it works again")
	}
	a.resumeIfDue("mine")
	a.resumeIfDue("mine")
	if got := prov.conn("mine").messages(); len(got) != 2 {
		t.Fatalf("carried on once: %q", got)
	}
}

func TestAWorkersJobWaitsWithIt(t *testing.T) {
	worker := chatSession("w1")
	worker.CreatedBy = "bot"
	a, _ := limitApp(t, worker)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Bots = []config.BotMeta{{ID: "b", SessionID: "bot-s"}}
		cfg.BotJobs = []config.BotJobMeta{{ID: "j", BotID: "b", SessionID: "w1", Status: bots.JobRunning}}
	})
	_ = a.sendToWorker("w1", "do it")
	since := time.Now().Add(-time.Second)
	runOut(a, "w1", &chat.UsageLimit{ResetsAt: time.Now().Add(-time.Hour).UnixMilli()})
	a.askLimitReset = func(string) int64 { return 0 }
	waitFor(t, "the job to fail", func() bool { return a.store.Get().BotJobs[0].Status == bots.JobFailed })
	if _, err := a.waitTurnEnd("w1", since, time.Second); err != nil {
		t.Fatalf("over, with no word of when: %v", err)
	}

	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.BotJobs[0].Status = bots.JobRunning })
	_ = a.sendToWorker("w1", "again")
	runOut(a, "w1", &chat.UsageLimit{ResetsAt: time.Now().Add(time.Hour).UnixMilli()})
	waitFor(t, "the wait", func() bool { return resumeOf(a, "w1") != nil })
	time.Sleep(30 * time.Millisecond)
	if got := a.store.Get().BotJobs[0].Status; got != bots.JobRunning {
		t.Fatalf("the job is %s", got)
	}
	// Cancelled meanwhile, there is nothing to carry on.
	_ = a.CancelBotJob("j")
	if resumeOf(a, "w1") != nil {
		t.Fatal("a cancelled job must not start again")
	}
}

func TestAnUnopenedSessionsWaitCanEnd(t *testing.T) {
	s := chatSession("s1")
	s.LimitResume = &config.LimitResume{At: time.Now().Add(-time.Hour).UnixMilli(), ItemID: "x"}
	s.View = "cli"
	a, _ := limitApp(t, s)
	if due := a.limitsDue(time.Now()); len(due) != 0 || resumeOf(a, "s1") != nil || a.chat.IsActive("s1") {
		t.Fatalf("due %v, waits %+v", due, resumeOf(a, "s1"))
	}
}
