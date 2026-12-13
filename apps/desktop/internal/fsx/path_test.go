package fsx

import (
	"os"
	"path/filepath"
	"testing"
)

func TestIsInside(t *testing.T) {
	root := t.TempDir()
	child := filepath.Join(root, "a", "b")
	if err := os.MkdirAll(child, 0o755); err != nil {
		t.Fatal(err)
	}
	if !IsInside(root, child) {
		t.Fatal("expected child inside root")
	}
	if IsInside(root, filepath.Join(root, "..", "outside")) {
		t.Fatal("expected outside path rejected")
	}
}

func TestReadWriteRoundTrip(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "hello.txt"), []byte("hi"), 0o644); err != nil {
		t.Fatal(err)
	}
	got := ReadFile(root, "hello.txt")
	if got.Kind != "text" || got.Content != "hi" {
		t.Fatalf("read: %+v", got)
	}
	w := WriteFile(root, "hello.txt", "bye")
	if !w.OK {
		t.Fatalf("write: %+v", w)
	}
	got = ReadFile(root, "hello.txt")
	if got.Content != "bye" {
		t.Fatalf("content %q", got.Content)
	}
}

func TestListAndSearch(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "pkg"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "pkg", "main.go"), []byte("package pkg\nfunc Hello() {}\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	files := ListFiles(root)
	if len(files) != 1 || files[0] != "pkg/main.go" {
		t.Fatalf("files: %v", files)
	}
	hits := Search(root, "Hello", SearchOptions{})
	if len(hits) == 0 {
		t.Fatal("expected search hit")
	}
}
