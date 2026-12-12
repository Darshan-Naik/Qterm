package project

import (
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
