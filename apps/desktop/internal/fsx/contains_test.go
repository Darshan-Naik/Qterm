package fsx

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func TestFilesContaining(t *testing.T) {
	dir := t.TempDir()
	a := filepath.Join(dir, "a.jsonl")
	b := filepath.Join(dir, "b.jsonl")
	_ = os.WriteFile(a, []byte(`{"text":"see https://github.com/acme/app/pull/42"}`+"\n"), 0o644)
	_ = os.WriteFile(b, []byte(`{"text":"nothing here"}`+"\n"), 0o644)
	files := []string{a, b, filepath.Join(dir, "missing.jsonl")}
	for name, got := range map[string]map[string]bool{
		"auto": FilesContaining(context.Background(), files, "PULL/42"),
		"scan": filesContainingScan(context.Background(), files, "PULL/42"),
	} {
		if !got[a] || got[b] || len(got) != 1 {
			t.Fatalf("%s: %v", name, got)
		}
	}
	if got := FilesContaining(context.Background(), files, "  "); len(got) != 0 {
		t.Fatalf("blank query: %v", got)
	}
}
