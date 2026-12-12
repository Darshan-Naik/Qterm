package project

import (
	"path/filepath"
	"testing"

	"qterm/internal/config"
)

func TestAddColorAndGroups(t *testing.T) {
	dir := t.TempDir()
	store := config.NewTestStore(filepath.Join(dir, "config.json"))
	svc := NewService(store)

	p, err := svc.Add(dir, "Demo")
	if err != nil {
		t.Fatal(err)
	}
	if p.Color == "" {
		t.Fatal("expected color")
	}

	g, err := svc.CreateGroup("Work")
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.MoveProjectToGroup(p.ID, g.ID); err != nil {
		t.Fatal(err)
	}
	got, ok := svc.Get(p.ID)
	if !ok || got.GroupID != g.ID {
		t.Fatalf("groupId %+v", got)
	}
	if err := svc.SetProjectColor(p.ID, "#60a5fa"); err != nil {
		t.Fatal(err)
	}
	got, _ = svc.Get(p.ID)
	if got.Color != "#60a5fa" {
		t.Fatalf("color %q", got.Color)
	}
	if err := svc.RemoveGroup(g.ID); err == nil {
		t.Fatal("expected non-empty group refusal")
	}
	if err := svc.MoveProjectToGroup(p.ID, ""); err != nil {
		t.Fatal(err)
	}
	if err := svc.RemoveGroup(g.ID); err != nil {
		t.Fatal(err)
	}
}
