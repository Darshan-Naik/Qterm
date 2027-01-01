package main

import (
	"testing"

	"qterm/internal/browser"
	"qterm/internal/config"
	"qterm/internal/orchestrators"
)

func TestRemoveProjectTakesItsWorkWithIt(t *testing.T) {
	needsAScreen(t)
	a, _, _ := newTestOrchestratorHarness(t)
	a.browser = browser.NewManager(nil, func(string) error { return nil })
	mine, _ := a.browser.Open("p1", "example.com", true)
	other, _ := a.browser.Open("p2", "example.com", true)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1"}, {ID: "p2"}}
		cfg.Sessions = []config.SessionMeta{{ID: "s1", ProjectID: "p1"}, {ID: "s2", ProjectID: "p2"}}
		cfg.Orchestrators = []config.OrchestratorMeta{{ID: "t1", ProjectID: "p1", Status: orchestrators.StatusActive}}
		cfg.OrchestratorMembers = []config.OrchestratorMemberMeta{{OrchestratorID: "t1", SessionID: "s1", Role: orchestrators.LeadRoleName}}
		cfg.BotJobs = []config.BotJobMeta{{ID: "j1", ProjectID: "p1"}, {ID: "j2", ProjectID: "p2"}}
		cfg.ArchivedBotJobs = []config.ArchivedBotJobMeta{{BotJobMeta: config.BotJobMeta{ID: "j3", ProjectID: "p1"}}}
	})
	if err := a.RemoveProject("p1"); err != nil {
		t.Fatal(err)
	}
	cfg := a.store.Get()
	if len(cfg.Projects) != 1 || len(cfg.Sessions) != 1 || len(cfg.Orchestrators) != 0 || len(cfg.OrchestratorMembers) != 0 {
		t.Fatalf("left behind: %#v", cfg)
	}
	// A bot's jobs are the bot's, whatever they were about.
	if len(cfg.BotJobs) != 2 || cfg.BotJobs[0].ProjectID != "home" || cfg.ArchivedBotJobs[0].ProjectID != "home" {
		t.Fatalf("jobs %+v %+v", cfg.BotJobs, cfg.ArchivedBotJobs)
	}
	if _, ok := a.browser.Get(mine.ID); ok {
		t.Fatal("its browser tab stayed")
	}
	if _, ok := a.browser.Get(other.ID); !ok {
		t.Fatal("another project's tab went")
	}
}
