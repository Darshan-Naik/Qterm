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

func TestIsInsideRejectsSymlinkEscape(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()
	secret := filepath.Join(outside, "secret.txt")
	if err := os.WriteFile(secret, []byte("top-secret"), 0o600); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(root, "escape")
	if err := os.Symlink(outside, link); err != nil {
		t.Skipf("symlinks unsupported: %v", err)
	}
	if IsInside(root, filepath.Join(link, "secret.txt")) {
		t.Fatal("expected existing symlink target outside root to be rejected")
	}
	if IsInside(root, filepath.Join(link, "new-file.txt")) {
		t.Fatal("expected non-existent path through escaping symlink to be rejected")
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
