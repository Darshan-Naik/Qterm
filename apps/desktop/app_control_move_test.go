package main

import (
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/project"
	ptymgr "qterm/internal/pty"
)

func TestMoveSessionIntoAWorktree(t *testing.T) {
	a, h, _ := newTestBotHarness(t)
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	t.Cleanup(a.pty.CloseAll)
	repo, other := gitRepo(t), t.TempDir()
	wt := filepath.Join(repo, ".worktree", "side")
	runGit(t, repo, "worktree", "add", "-q", "-b", "side", wt)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1", Name: "Core", Path: repo}, {ID: "p2", Name: "Other", Path: other}, {ID: "p3", Name: "Gone", Path: filepath.Join(other, "gone")}}
		for i := range cfg.Sessions {
			if s := &cfg.Sessions[i]; s.ID == "user-s1" {
				s.ProjectID, s.Cwd, s.View = "p1", repo, "cli"
				s.AgentCLI, s.AgentSessionID = "codex", "conv-1"
			}
		}
	})
	move := func(args map[string]any) (map[string]any, error) {
		out, err := control.RunTool(h, "move_session", "user-s1", args)
		m, _ := out.(map[string]any)
		return m, err
	}

	if _, err := move(map[string]any{}); err == nil {
		t.Fatal("moved nowhere")
	}
	if _, err := move(map[string]any{"projectId": "p1"}); err == nil || !strings.Contains(err.Error(), "already in") {
		t.Fatalf("it is there already: %v", err)
	}
	if _, err := move(map[string]any{"projectId": "p3"}); err == nil {
		t.Fatal("moved into a project whose folder is gone")
	}
	if _, err := move(map[string]any{"cwd": filepath.Join(repo, "nope")}); err == nil {
		t.Fatal("moved into a folder that isn't there")
	}

	// A worktree says whose it is, and the same project is no reason to refuse.
	if _, err := move(map[string]any{"cwd": ".worktree/side"}); err != nil {
		t.Fatal(err)
	}
	if m, _ := a.sessionMeta("user-s1"); m.Cwd != wt || m.ProjectID != "p1" {
		t.Fatalf("not in the worktree: %+v", m)
	}
	if _, err := move(map[string]any{"projectId": "p1"}); err != nil {
		t.Fatalf("and back to the project's own folder: %v", err)
	}
	if _, err := move(map[string]any{"projectId": "p2"}); err != nil {
		t.Fatal(err)
	}
	if m, _ := a.sessionMeta("user-s1"); m.Cwd != other || m.ProjectID != "p2" {
		t.Fatalf("not in the other project: %+v", m)
	}
	if _, err := move(map[string]any{"cwd": wt}); err != nil {
		t.Fatal(err)
	}
	if m, _ := a.sessionMeta("user-s1"); m.ProjectID != "p1" {
		t.Fatalf("filed under the wrong project: %+v", m)
	}
	if out, err := move(map[string]any{"projectId": project.HomeID}); err != nil || out["cwd"] == "" {
		t.Fatalf("home: %v %v", out, err)
	}
}
