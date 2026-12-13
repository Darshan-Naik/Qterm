package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestListAgentPlans(t *testing.T) {
	home := t.TempDir()
	claudeDir := filepath.Join(home, ".claude", "plans")
	brainDir := filepath.Join(home, ".gemini", "antigravity-cli", "brain", "conv-123")
	if err := os.MkdirAll(claudeDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(brainDir, 0o755); err != nil {
		t.Fatal(err)
	}

	p1 := filepath.Join(claudeDir, "older-plan.md")
	if err := os.WriteFile(p1, []byte("# Older Plan\n\nDetails."), 0o644); err != nil {
		t.Fatal(err)
	}
	p2 := filepath.Join(brainDir, "implementation_plan.md")
	if err := os.WriteFile(p2, []byte("# Newer Brain Plan\n\nSteps."), 0o644); err != nil {
		t.Fatal(err)
	}
	older := time.Now().Add(-2 * time.Hour)
	newer := time.Now().Add(-1 * time.Minute)
	_ = os.Chtimes(p1, older, older)
	_ = os.Chtimes(p2, newer, newer)

	got := listAgentPlansFrom(home)
	if len(got) != 2 {
		t.Fatalf("len=%d want 2 (%+v)", len(got), got)
	}
	if got[0].Path != p2 || got[0].Name != "Newer Brain Plan" {
		t.Fatalf("first=%+v want %s", got[0], p2)
	}
	if got[1].Path != p1 || got[1].Name != "Older Plan" {
		t.Fatalf("second=%+v want %s", got[1], p1)
	}
}
