package main

import (
	"testing"

	"qterm/internal/browser"
	"qterm/internal/config"
	"qterm/internal/teams"
)

func TestRemoveProjectTakesItsWorkWithIt(t *testing.T) {
	a, _, _ := newTestTeamHarness(t)
	a.browser = browser.NewManager(nil, func(string) error { return nil })
	mine, _ := a.browser.Open("p1", "example.com", true)
	other, _ := a.browser.Open("p2", "example.com", true)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1"}, {ID: "p2"}}
		cfg.Sessions = []config.SessionMeta{{ID: "s1", ProjectID: "p1"}, {ID: "s2", ProjectID: "p2"}}
		cfg.Teams = []config.TeamMeta{{ID: "t1", ProjectID: "p1", Status: teams.StatusActive}}
		cfg.TeamMembers = []config.TeamMemberMeta{{TeamID: "t1", SessionID: "s1", Role: teams.LeadRoleName}}
		cfg.BotJobs = []config.BotJobMeta{{ID: "j1", ProjectID: "p1"}, {ID: "j2", ProjectID: "p2"}}
		cfg.ArchivedBotJobs = []config.ArchivedBotJobMeta{{BotJobMeta: config.BotJobMeta{ID: "j3", ProjectID: "p1"}}}
	})
	if err := a.RemoveProject("p1"); err != nil {
		t.Fatal(err)
	}
	cfg := a.store.Get()
	if len(cfg.Projects) != 1 || len(cfg.Sessions) != 1 || len(cfg.Teams) != 0 || len(cfg.TeamMembers) != 0 || len(cfg.BotJobs) != 1 || len(cfg.ArchivedBotJobs) != 0 {
		t.Fatalf("left behind: %#v", cfg)
	}
	if _, ok := a.browser.Get(mine.ID); ok {
		t.Fatal("its browser tab stayed")
	}
	if _, ok := a.browser.Get(other.ID); !ok {
		t.Fatal("another project's tab went")
	}
}
