package bots

import (
	"fmt"
	"testing"
	"time"

	"qterm/internal/config"
)

func jobsFixture() config.AppConfig {
	return config.AppConfig{
		Bots: []config.BotMeta{{ID: "b1"}},
		Sessions: []config.SessionMeta{
			{ID: "w1", Name: "Lint", Kind: "agent", Cwd: "/wt/a", ProjectID: "p1", AgentSessionID: "conv-1"},
			{ID: "mine", Kind: "agent", Cwd: "/repo"},
		},
		BotJobs: []config.BotJobMeta{
			{ID: "j1", BotID: "b1", SessionID: "w1", Status: JobDone, Cwd: "/wt/a", EndedAt: 10},
			{ID: "j2", BotID: "b1", Status: JobRunning},
		},
	}
}

func TestArchiveAndRestoreJob(t *testing.T) {
	cfg := jobsFixture()
	now := time.UnixMilli(5_000)
	if _, ok := ArchiveJob(&cfg, "j2", now); ok {
		t.Fatal("a live job stays")
	}
	if _, ok := ArchiveJob(&cfg, "j1", now); !ok {
		t.Fatal("not archived")
	}
	archived, ok := FindArchivedJob(cfg, "j1")
	if !ok || archived.ArchivedAt != 5_000 || archived.Session == nil || archived.Session.ID != "w1" {
		t.Fatalf("archived %+v", archived)
	}
	// Closing the worker is the caller's; do it here.
	cfg.Sessions = cfg.Sessions[1:]

	reopened := cfg
	reopened.Sessions = append([]config.SessionMeta{{ID: "x", AgentSessionID: "conv-1"}}, cfg.Sessions...)
	if _, _, err := RestoreJob(&reopened, "j1", "", now); err == nil {
		t.Fatal("its conversation is a session of the user's by now")
	}

	job, session, err := RestoreJob(&cfg, "j1", "/repo", now)
	if err != nil {
		t.Fatal(err)
	}
	if session.Cwd != "/repo" || job.Cwd != "/wt/a" || job.RestoredAt != 5_000 {
		t.Fatalf("its folder is gone, so it goes on in another: %+v %+v", job, session)
	}
	if len(cfg.ArchivedBotJobs) != 0 || len(cfg.BotJobs) != 2 || len(cfg.Sessions) != 2 {
		t.Fatalf("config %+v", cfg)
	}
	if _, _, err := RestoreJob(&cfg, "j1", "", now); err == nil {
		t.Fatal("no longer archived")
	}
}

func TestArchiveKeepsTheNewestOfEachBot(t *testing.T) {
	cfg := config.AppConfig{ArchivedBotJobs: []config.ArchivedBotJobMeta{{BotJobMeta: config.BotJobMeta{ID: "other", BotID: "b2"}}}}
	for i := 0; i < ArchivedJobsKept+5; i++ {
		id := fmt.Sprint(i)
		cfg.BotJobs = append(cfg.BotJobs, config.BotJobMeta{ID: id, BotID: "b1", Status: JobDone})
		ArchiveJob(&cfg, id, time.UnixMilli(int64(i)))
	}
	mine := 0
	for _, j := range cfg.ArchivedBotJobs {
		if j.BotID == "b1" {
			mine++
		}
	}
	if mine != ArchivedJobsKept || len(cfg.ArchivedBotJobs) != ArchivedJobsKept+1 {
		t.Fatalf("kept %d of %d", mine, len(cfg.ArchivedBotJobs))
	}
	if cfg.ArchivedBotJobs[0].ID != fmt.Sprint(ArchivedJobsKept+4) {
		t.Fatalf("newest first, got %s", cfg.ArchivedBotJobs[0].ID)
	}
}

func TestOverflowJobs(t *testing.T) {
	var jobs []config.BotJobMeta
	for i := 0; i < EndedJobsKept+3; i++ {
		jobs = append(jobs, config.BotJobMeta{ID: fmt.Sprint(i), BotID: "b1", Status: JobDone, EndedAt: int64(i + 1)})
	}
	jobs = append(jobs, config.BotJobMeta{ID: "live", BotID: "b1", Status: JobRunning}, config.BotJobMeta{ID: "b2", BotID: "b2", Status: JobDone})
	if got := fmt.Sprint(OverflowJobs(jobs, "b1", nil)); got != "[2 1 0]" {
		t.Fatalf("oldest go, got %s", got)
	}
	// Brought back lately counts as recent; an end the bot hasn't heard isn't over.
	jobs[0].RestoredAt = 1_000
	if got := fmt.Sprint(OverflowJobs(jobs, "b1", map[string]bool{"1": true})); got != "[3 2]" {
		t.Fatalf("got %s", got)
	}
}

func TestSettleAtLaunch(t *testing.T) {
	cfg := jobsFixture()
	cfg.BotJobs = append(cfg.BotJobs, config.BotJobMeta{ID: "orphan", BotID: "gone", Status: JobDone})
	cfg.ArchivedBotJobs = []config.ArchivedBotJobMeta{{BotJobMeta: config.BotJobMeta{ID: "o2", BotID: "gone"}}}
	if !SettleAtLaunch(&cfg, time.UnixMilli(9)) {
		t.Fatal("something changed")
	}
	j, _ := FindJob(cfg, "j2")
	if j.Status != JobFailed || j.Result == "" || j.EndedAt != 9 {
		t.Fatalf("cut short: %+v", j)
	}
	if len(cfg.BotJobs) != 2 || len(cfg.ArchivedBotJobs) != 0 {
		t.Fatalf("jobs of a bot that is gone: %+v", cfg)
	}
	if SettleAtLaunch(&cfg, time.UnixMilli(10)) {
		t.Fatal("nothing left to settle")
	}
}

func TestHiddenWorktrees(t *testing.T) {
	cfg := jobsFixture()
	cfg.Bots[0].WorktreeIDs = []string{"/wt/a", "/wt/b"}
	kept := func(id string) bool { return id == "w1" }
	if h := HiddenWorktrees(cfg, kept); !h["/wt/a"] || !h["/wt/b"] {
		t.Fatalf("what a bot runs doesn't bring one into view: %v", h)
	}
	cfg.Sessions = append(cfg.Sessions, config.SessionMeta{ID: "u", Kind: "terminal", Cwd: "/wt/b"})
	if !HiddenWorktrees(cfg, kept)["/wt/b"] {
		t.Fatal("nor does a terminal")
	}
	// Handed over: the session is the user's.
	if h := HiddenWorktrees(cfg, func(string) bool { return false }); h["/wt/a"] || !h["/wt/b"] {
		t.Fatalf("hidden %v", h)
	}
	// A non-archived user orchestrator in a worktree also brings it into view.
	cfg.Orchestrators = []config.OrchestratorMeta{
		{ID: "o1", LeadSessionID: "lead-1", Cwd: "/wt/b"},
	}
	if h := HiddenWorktrees(cfg, kept); h["/wt/b"] {
		t.Fatalf("user orchestrator should unhide /wt/b: %v", h)
	}
	// An orchestrator kept by a bot, or archived, leaves its worktree hidden.
	if h := HiddenWorktrees(cfg, func(id string) bool { return id == "w1" || id == "lead-1" }); !h["/wt/b"] {
		t.Fatalf("bot-kept orchestrator should keep /wt/b hidden: %v", h)
	}
	cfg.Orchestrators[0].ArchivedAt = 1
	if h := HiddenWorktrees(cfg, kept); !h["/wt/b"] {
		t.Fatalf("archived orchestrator should keep /wt/b hidden: %v", h)
	}
}

func TestAJobOutlivesTheProjectItWasAbout(t *testing.T) {
	cfg := jobsFixture()
	cfg.BotJobs[0].ProjectID = "p1"
	cfg.ArchivedBotJobs = []config.ArchivedBotJobMeta{{BotJobMeta: config.BotJobMeta{ID: "old", BotID: "b1", ProjectID: "p1", Cwd: "/wt/a"}}}
	RemoveProject(&cfg, "p1")
	if j := cfg.BotJobs[0]; len(cfg.BotJobs) != 2 || j.ProjectID != "home" || j.Cwd != "" {
		t.Fatalf("jobs %+v", cfg.BotJobs)
	}
	if j := cfg.ArchivedBotJobs[0]; j.ProjectID != "home" || j.Cwd != "" {
		t.Fatalf("archived %+v", j)
	}
}

func TestWhatABotRanIsTheUsersOnceItIsGone(t *testing.T) {
	cfg := jobsFixture()
	cfg.Sessions = append(cfg.Sessions, config.SessionMeta{ID: "run", BotRun: &config.BotRun{BotID: "b1", ReadOnly: true}},
		config.SessionMeta{ID: "stray", BotRun: &config.BotRun{BotID: "gone", ReadOnly: true}})
	SettleAtLaunch(&cfg, time.UnixMilli(9))
	if cfg.Sessions[2].BotRun == nil || cfg.Sessions[3].BotRun != nil {
		t.Fatalf("sessions %+v", cfg.Sessions)
	}
	if _, workers, err := RemoveBot(&cfg, "b1"); err != nil || len(workers) != 1 || cfg.Sessions[2].BotRun != nil {
		t.Fatalf("workers %v, sessions %+v", workers, cfg.Sessions)
	}
}

func TestMoods(t *testing.T) {
	if len(Moods) != 17 || !ValidMood("grateful") || ValidMood(NeutralMood) || ValidMood("") {
		t.Fatalf("moods %v", Moods)
	}
	for seconds, want := range map[float64]time.Duration{0: MoodDefault, -4: MoodDefault, 0.2: time.Second, 12: 12 * time.Second, 9999: MoodMax} {
		if got := MoodDuration(seconds); got != want {
			t.Errorf("MoodDuration(%v) = %v, want %v", seconds, got, want)
		}
	}
}
