package main

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"qterm/internal/config"
	"qterm/internal/orchestrators"
)

func TestASeatCanReadItsRolesFolders(t *testing.T) {
	home, cwd, shared := t.TempDir(), t.TempDir(), t.TempDir()
	t.Setenv("HOME", home)
	for _, dir := range []string{filepath.Join(cwd, "docs"), filepath.Join(home, "guides")} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	file := filepath.Join(shared, "notes.md")
	if err := os.WriteFile(file, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	a, _ := activityApp(t, func(cfg *config.AppConfig) {
		cfg.Orchestrators = []config.OrchestratorMeta{{ID: "t", Status: "active"}}
		cfg.OrchestratorMembers = []config.OrchestratorMemberMeta{{OrchestratorID: "t", SessionID: "m", Role: "docs-writer"}}
		cfg.OrchestratorRoles = []config.OrchestratorRoleMeta{{ID: "docs-writer", Name: "docs-writer", Label: "Docs writer"}}
	})
	if err := orchestrators.SaveRoleExtras(a.store.DataDir(), map[string]orchestrators.RoleExtra{
		"docs-writer": {Resources: []string{"docs/", "~/guides", shared, shared + "/", file, "/not/there"}},
	}); err != nil {
		t.Fatal(err)
	}
	got := a.seatReadDirs("m", cwd)
	if want := []string{filepath.Join(home, "guides"), shared}; !slices.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	if a.seatReadDirs("someone", cwd) != nil {
		t.Fatal("no seat, no folders")
	}
}
