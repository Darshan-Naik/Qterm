package main

import (
	"strings"
	"testing"

	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/memory"
	"qterm/internal/project"
	ptymgr "qterm/internal/pty"
	"qterm/internal/sessionlaunch"
)

func withRun(a *App, readOnly bool) {
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = append(cfg.Sessions, config.SessionMeta{
			ID: "run", Name: "Upgrade", ProjectID: "p1", Kind: sessionlaunch.KindAgent, View: sessionlaunch.ViewChat,
			BotRun: &config.BotRun{BotID: "b1", ReadOnly: readOnly},
		})
		cfg.Bots[0].FollowedSessionIDs = []string{"run"}
	})
}

func TestABotKeepsWhatItRunsUntilItIsHandedOver(t *testing.T) {
	a, h, delivered := newTestBotHarness(t)
	withRun(a, true)
	if a.guardChatUser("run") == nil || a.ArchiveSession("run") == nil || a.guardUserInput("run") == nil {
		t.Fatal("the user only watches it")
	}
	if a.sessionPart("run") != bots.PartKept || a.keptBy("run") != "b1" || a.notifyRuleFor("run") != notifyNothing {
		t.Fatal("it is the bot's own business")
	}
	refusal(t, h, "bot_set_access", "bot-s2", map[string]any{"sessionId": "run", "readOnly": false}, "did not start that one")
	refusal(t, h, "bot_follow_session", "bot-s2", map[string]any{"sessionId": "run"}, "not a session a bot can follow")

	// Its turns are the bot's news.
	a.reportToFollowers("run", bots.FollowFinished, "Upgraded.")
	if got := bots.ParseFollowMessage(delivered.wait(t, "bot-s1", 1)[0]); got == nil || got.Body != "Upgraded." {
		t.Fatalf("news %+v", got)
	}
	a.chat.SetWorking("bot-s1", false)

	if err := a.SetBotRunAccess("run", false); err != nil {
		t.Fatal(err)
	}
	if a.guardChatUser("run") != nil || a.guardUserLifecycle("run") != nil || a.keptBy("run") != "" {
		t.Fatal("taken over, it is the user's")
	}
	if got := bots.ParseFollowMessage(delivered.wait(t, "bot-s1", 2)[1]); got == nil || got.What != bots.FollowTakenOver {
		t.Fatalf("news %+v", got)
	}
	a.updateSessionMeta("run", func(s *config.SessionMeta) { s.View = sessionlaunch.ViewCLI })
	if err := a.SetBotRunAccess("run", true); err == nil {
		t.Fatal("a bot can't hold a terminal")
	}
	a.updateSessionMeta("run", func(s *config.SessionMeta) { s.View = sessionlaunch.ViewChat })
	if _, err := control.RunTool(h, "bot_set_access", "bot-s1", map[string]any{"sessionId": "run", "readOnly": true}); err != nil || a.keptBy("run") != "b1" {
		t.Fatalf("the bot takes it back: %v", err)
	}
}

func TestABotPutsAwayOnlyWhatItMay(t *testing.T) {
	a, h, _ := newTestBotHarness(t)
	withRun(a, true)
	end := func(ids ...any) map[string]any { return map[string]any{"sessionIds": ids} }
	refusal(t, h, "bot_end_sessions", "bot-s1", end("run", "user-s1"), "is the user's")
	refusal(t, h, "bot_end_sessions", "bot-s1", end("bot-s2"), "not yours")
	refusal(t, h, "bot_end_sessions", "bot-s2", end("run"), "run by Reviewer")
	if meta, _ := a.sessionMeta("run"); meta.Archived {
		t.Fatal("all or none")
	}
	if _, err := control.RunTool(h, "bot_end_sessions", "bot-s1", map[string]any{"sessionIds": []any{"run", "user-s1"}, "userAsked": true}); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"run", "user-s1"} {
		if meta, _ := a.sessionMeta(id); !meta.Archived || meta.BotRun != nil {
			t.Errorf("%s: %+v", id, meta)
		}
	}
	if b, _ := a.botByID("b1"); len(b.FollowedSessionIDs) != 0 {
		t.Errorf("still follows %v", b.FollowedSessionIDs)
	}
}

func TestATeamABotKeepsIsItsToSteer(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	withRun(a, true)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Orchestrators = []config.OrchestratorMeta{{ID: "t1", Title: "Ship", LeadSessionID: "run", Status: "active"}}
		cfg.OrchestratorMembers = []config.OrchestratorMemberMeta{{OrchestratorID: "t1", SessionID: "run", Role: "lead", State: "active"}}
	})
	if a.PauseOrchestrator("t1") == nil || a.DeleteOrchestrator("t1") == nil || a.SetOrchestratorArchived("t1", true) == nil {
		t.Fatal("the user watches it")
	}
	if dto := a.ListOrchestrators()[0]; dto.KeptBy != "b1" {
		t.Fatalf("listed under its bot: %+v", dto)
	}
	if live, needs, _ := a.botJobStats("b1"); live != 2 || needs != 0 {
		t.Fatalf("its team counts with its job: %d live, %d waiting", live, needs)
	}
	if err := a.StopAllBotJobs("b1"); err != nil {
		t.Fatal(err)
	}
	if o, _ := a.orchestratorMeta("t1"); o.Status != "paused" {
		t.Fatalf("stopping everything stops the team: %s", o.Status)
	}
	if err := a.SetBotRunAccess("run", false); err != nil || a.ResumeOrchestrator("t1") != nil {
		t.Fatalf("taken over, it is the user's: %v", err)
	}
}

func TestJobsAndRunsOfABot(t *testing.T) {
	a, prov := newChatTestApp(t, config.SessionMeta{ID: "bot-s", Name: "Scout", View: sessionlaunch.ViewChat, Kind: sessionlaunch.KindAgent, AdapterID: "claude", BotID: "b1"})
	prov.modes = []string{chat.ModeAsk, chat.ModeAuto}
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	a.projects = project.NewService(a.store)
	t.Cleanup(func() { a.pty.CloseAll(); a.mailroom().Close() })
	repo := gitRepo(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1", Name: "Core", Path: repo}}
		cfg.Bots = []config.BotMeta{{ID: "b1", Name: "Scout", Soul: "Quick.", AdapterID: "claude", SessionID: "bot-s"}}
	})
	bot, _ := a.botByID("b1")

	job, err := a.dispatchBotJob(botJobInput{Bot: bot, ProjectID: "p1", Title: "Look", Brief: "Look at it"})
	if err != nil {
		t.Skip("no agent here can run a bot:", err)
	}
	work := memory.BotWorkDir(a.store.DataDir(), "b1")
	meta, _ := a.sessionMeta(job.SessionID)
	if meta.Cwd != work || normProjectID(meta.ProjectID) != project.HomeID || job.ProjectID != "p1" {
		t.Fatalf("a worker runs in its bot's folder: %+v", meta)
	}
	if brief := a.chatInstructions(meta); !strings.Contains(brief, repo) || !strings.Contains(brief, work) {
		t.Fatal("it is told what its job is about, and where it works")
	}
	if folder := a.BotFiles("b1"); len(folder.Files) != 0 {
		t.Fatalf("what workers make isn't the bot's to show: %+v", folder.Files)
	}
	if _, err := a.TakeOverBotJob(job.ID); err != nil {
		t.Fatal(err)
	}
	if meta, _ := a.sessionMeta(job.SessionID); meta.ProjectID != "p1" || meta.Cwd != work {
		t.Fatalf("taken over, it is listed where it is about: %+v", meta)
	}

	place, err := a.checkoutOf("bot-s", "p1", "fix/a")
	if err != nil {
		t.Fatal(err)
	}
	run, err := a.startBotRun(botRunInput{Bot: bot, Place: place, Name: "Fix", Prompt: "Fix it", Pick: a.pickOf(meta), ReadOnly: true})
	if err != nil {
		t.Fatal(err)
	}
	if run.ProjectID != "p1" || run.Cwd != place.cwd || a.keptBy(run.ID) != "b1" || a.chat.PermissionMode(run.ID) != chat.ModeAuto {
		t.Fatalf("a run works in the project, by itself: %+v", run)
	}
	if !a.hiddenWorktrees()[place.cwd] {
		t.Fatal("its worktree is the bot's")
	}
	if b, _ := a.botByID("b1"); len(b.FollowedSessionIDs) != 1 {
		t.Fatalf("a bot hears of what it starts: %v", b.FollowedSessionIDs)
	}
	if brief := a.chatInstructions(run); !strings.Contains(brief, "Scout started this session") {
		t.Fatal("it isn't told who it works for")
	}
}

func TestWhatABotSaidIsUnreadUntilSeen(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	unread := func() int { b, _ := a.botByID("b1"); return b.Unread }
	say := func(id, text string) {
		_, _ = a.chat.SubmitApp("bot-s1", "ask", false)
		a.chat.UpsertItem("bot-s1", chat.Item{Kind: "assistant", ID: id, Text: text})
		a.chat.SetWorking("bot-s1", false)
	}
	say("a1", "One.")
	say("a2", bots.NothingToSay)
	say("a3", "Two.")
	if unread() != 2 {
		t.Fatalf("%d unread", unread())
	}
	a.MarkBotRead("b1", "a1")
	if unread() != 1 {
		t.Fatalf("%d unread after the first", unread())
	}
	a.MarkBotRead("b1", "a3")
	if unread() != 0 {
		t.Fatalf("%d unread after the last", unread())
	}
}

func TestABotsAlertIsSaidWithItsReply(t *testing.T) {
	a, h, _ := newTestBotHarness(t)
	_, _ = a.chat.SubmitApp("bot-s1", "scheduled run", false)
	if got, err := h.NotifyUser("bot-s1", "", "The build is red", false); err != nil || got.Delivered {
		t.Fatalf("said at once: %+v %v", got, err)
	}
	if says := a.botSays("bot-s1", "—"); says != "The build is red" || !a.turnIsNews("bot-s1", "—") {
		t.Fatalf("said when the turn ends: %q", says)
	}
	a.chat.SetWorking("bot-s1", false)
	_, _ = a.chat.SubmitApp("bot-s1", "next", false)
	if a.botAlert("bot-s1") != "" {
		t.Fatal("it was for the turn before")
	}
	if says := a.botSays("bot-s1", "⚠️ Warning: mail is signed out.\n\nTwo new."); says != "Two new." {
		t.Fatalf("says %q", says)
	}
}
