package main

import (
	"fmt"
	"testing"
	"time"

	"qterm/internal/bots"
	"qterm/internal/config"
)

func TestPruneBotJobsKeepsRecentEnded(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	now := time.Now()
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := 0; i < 25; i++ {
			cfg.BotJobs = append(cfg.BotJobs, config.BotJobMeta{
				ID: fmt.Sprintf("e%d", i), BotID: "b1", Status: bots.JobDone, CreatedAt: now,
				EndedAt: now.Add(-time.Duration(i) * time.Minute).UnixMilli(),
			})
		}
		cfg.BotJobs = append(cfg.BotJobs, config.BotJobMeta{
			ID: "old", BotID: "b2", Status: bots.JobFailed, CreatedAt: now,
			EndedAt: now.Add(-4 * 24 * time.Hour).UnixMilli(),
		})
	})
	a.pruneBotJobs("b1")
	a.pruneBotJobs("b2")
	count := map[string]int{}
	ids := map[string]bool{}
	for _, j := range a.store.Get().BotJobs {
		count[j.BotID]++
		ids[j.ID] = true
	}
	// b1: its live job plus the 20 most recent ended ones.
	if count["b1"] != 21 || !ids["j1"] || !ids["e0"] || ids["e20"] {
		t.Fatalf("b1 jobs %v", ids)
	}
	if ids["old"] {
		t.Fatal("a job ended over three days ago should go")
	}
}

func TestWorktreeSweepLeavesFreshAndJobWorktrees(t *testing.T) {
	a, _, _ := newTestBotHarness(t)
	fresh := "/tmp/wt-fresh"
	a.noteWorktreeMade(fresh)
	used := a.store.Get().Projects[0].Path
	gone := "/tmp/wt-unknown"
	kept := a.sweepWorktreePaths([]string{fresh, used, gone})
	if len(kept) != 2 || kept[0] != fresh || kept[1] != used {
		t.Fatalf("kept %v", kept)
	}
}
