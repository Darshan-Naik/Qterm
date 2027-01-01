//go:build !engine

package main

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"testing"

	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/project"
)

func TestWriteQuickEntryImage(t *testing.T) {
	want := []byte("png-bytes")
	path, err := writeQuickEntryImage(chat.Image{MediaType: "image/png", Data: base64.StdEncoding.EncodeToString(want)})
	if err != nil {
		t.Fatal(err)
	}
	defer os.Remove(path)
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Fatalf("got %q, want %q", got, want)
	}
}

func TestSubmitQuickEntryWithNeedsProjectAndPrompt(t *testing.T) {
	a := &App{}
	if res := a.SubmitQuickEntryWith(QuickEntryInput{Text: "hi"}); res.OK || res.Error == "" {
		t.Fatalf("missing project should fail, got %+v", res)
	}
	if res := a.SubmitQuickEntryWith(QuickEntryInput{ProjectID: "p"}); res.OK || res.Error == "" {
		t.Fatalf("empty prompt should fail, got %+v", res)
	}
	if res := a.SubmitQuickEntryWith(QuickEntryInput{ProjectID: "p", Text: "hi", ImageDataURL: "data:image/png;base64,"}); res.OK {
		t.Fatalf("bad image should fail, got %+v", res)
	}
}

func TestQuickEntryAdapterRefusesPlainTerminal(t *testing.T) {
	a := &App{}
	if _, err := a.quickEntryAdapter("plain"); err == nil {
		t.Fatal("plain terminal should be refused")
	}
}

func TestQuickEntryOffersAProjectsWorktrees(t *testing.T) {
	repo := gitRepo(t)
	tree := filepath.Join(repo, ".worktree", "fix")
	runGit(t, repo, "worktree", "add", "-q", "-b", "fix", tree)
	a, _ := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Projects = []config.ProjectMeta{{ID: "p", Name: "App", Path: repo}, {ID: "plain", Name: "Notes", Path: t.TempDir()}}
	})
	a.projects = project.NewService(a.store)
	got := a.QuickEntryWorktrees()
	if len(got) != 1 || len(got["p"]) != 1 || got["p"][0].Branch != "fix" {
		t.Fatalf("got %+v", got)
	}
	res := a.SubmitQuickEntryWith(QuickEntryInput{ProjectID: "p", Worktree: filepath.Join(repo, "gone"), Text: "hi"})
	if res.OK || res.Error != "That worktree is gone. Pick another." {
		t.Fatalf("sent to a worktree that isn't there: %+v", res)
	}
}
