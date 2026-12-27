package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/chat"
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

func TestSwitchToWorktreeTakesTheConversationAlong(t *testing.T) {
	repo := gitRepo(t)
	s := chatSession("s1")
	s.ProjectID, s.Cwd, s.AgentCLI, s.AgentSessionID = "p1", repo, "fake", "conv-1"
	a, prov := newChatTestApp(t, s)
	prov.history = []chat.Item{{Kind: "user", ID: "u", Text: "fix the parser"}, {Kind: "assistant", ID: "r", Text: "On it."}}
	trackActivity(a)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p1", Name: "Core", Path: repo}}
	})
	a.projects = project.NewService(a.store)
	a.pty = ptymgr.NewManager("/bin/sh", nil, nil)
	t.Cleanup(a.pty.CloseAll)
	if _, err := a.pty.Create(ptymgr.CreateOpts{ID: "s1", Name: "s1", ProjectID: "p1", Cwd: repo}); err != nil {
		t.Fatal(err)
	}
	h := &controlHost{app: a}
	if err := os.WriteFile(filepath.Join(repo, "wip.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}

	_ = a.submitPrompt("s1", "do it on a branch")
	out, err := control.RunTool(h, "switch_to_worktree", "s1", map[string]any{"branch": "side", "prompt": "run the\ntests"})
	if err != nil {
		t.Fatal(err)
	}
	res := out.(map[string]any)
	wt := res["cwd"].(string)
	if res["uncommittedLeftBehind"] != true || !isDir(wt) {
		t.Fatalf("result %+v", res)
	}
	if m, _ := a.sessionMeta("s1"); m.Cwd != repo {
		t.Fatal("moved in the middle of its turn")
	}
	if _, err := control.RunTool(h, "switch_to_worktree", "s1", map[string]any{"branch": "other"}); err == nil {
		t.Fatal("one move at a time")
	}
	before := prov.conn("s1")
	a.chat.SetWorking("s1", false)
	waitFor(t, "the move", func() bool { c := prov.conn("s1"); return c != before && len(c.messages()) == 1 })

	// This agent can't resume elsewhere, so it is handed what was said.
	got := prov.conn("s1").messages()[0]
	for _, want := range []string{"fix the parser", "running in " + wt + " (branch side)", "run the tests"} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %q in %q", want, got)
		}
	}
	m, _ := a.sessionMeta("s1")
	if m.Cwd != wt || m.ProjectID != "p1" || prov.opts["s1"].Cwd != wt || prov.opts["s1"].ResumeID != "" || len(m.EarlierConversations) != 1 {
		t.Fatalf("session %+v", m)
	}
	if list := a.ListSessions(); len(list) != 1 || list[0].Cwd != wt {
		t.Fatalf("listed where it was: %+v", list)
	}
	waitFor(t, "it to be settled", func() bool { return !isMoving("s1") })
	a.chat.SetWorking("s1", false)
	if _, err := control.RunTool(h, "switch_to_worktree", "s1", map[string]any{"branch": "side"}); err == nil || !strings.Contains(err.Error(), "already on") {
		t.Fatalf("it is there: %v", err)
	}
}
