package project

import (
	"os"
	"path/filepath"
	"testing"

	"qterm/internal/config"
)

func TestReorder(t *testing.T) {
	dir := t.TempDir()
	store := config.NewTestStore(filepath.Join(dir, "config.json"))
	svc := NewService(store)

	var ids []string
	for _, name := range []string{"a", "b", "c", "d"} {
		p, err := svc.Add(filepath.Join(dir, name), name)
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, p.ID)
	}

	// Unknown and duplicate ids are ignored; missing ones keep their order at the end.
	if err := svc.Reorder([]string{ids[2], "nope", ids[0], ids[2]}); err != nil {
		t.Fatal(err)
	}
	got := []string{}
	for _, p := range svc.List() {
		got = append(got, p.Name)
	}
	want := []string{"c", "a", "b", "d"}
	if len(got) != len(want) {
		t.Fatalf("order %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("order %v, want %v", got, want)
		}
	}
}

func TestAddingATrackedFolderReturnsItsProject(t *testing.T) {
	dir := t.TempDir()
	svc := NewService(config.NewTestStore(filepath.Join(dir, "config.json")))
	repo, link := filepath.Join(dir, "repo"), filepath.Join(dir, "link")
	if err := os.Mkdir(repo, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(repo, link); err != nil {
		t.Fatal(err)
	}
	first, err := svc.Add(repo, "mine")
	if err != nil {
		t.Fatal(err)
	}
	for _, spelling := range []string{repo, repo + "/", link} {
		again, err := svc.Add(spelling, "other")
		if err != nil || again.ID != first.ID || again.Name != "mine" {
			t.Fatalf("%s: %+v, %v", spelling, again, err)
		}
	}
}
