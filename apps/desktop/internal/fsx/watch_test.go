package fsx

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestIsGitState(t *testing.T) {
	for rel, want := range map[string]bool{
		".git/HEAD": true, ".git/index": true, ".git/refs/heads/main": true, ".git/MERGE_HEAD": true,
		".git/index.lock": false, ".git/objects/ab/cd": false, ".git/logs/HEAD": false,
		"src/index": false, "pkg/.git/HEAD": false, ".gitignore": false, "": false,
	} {
		if got := isGitState(rel); got != want {
			t.Errorf("%q: %v", rel, got)
		}
	}
}

func TestWatchTellsOfChanges(t *testing.T) {
	dir := t.TempDir()
	for _, d := range []string{"src", "node_modules", ".git"} {
		if err := os.Mkdir(filepath.Join(dir, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if !Watch(dir) {
		t.Skip("no file events here")
	}
	defer InvalidateFileCache(dir)
	changed := make(chan string, 64)
	OnChange(func(p string) {
		if p == dir { // other tests' folders may still have news
			changed <- p
		}
	})
	defer OnChange(nil)

	heard := func(wait time.Duration) bool {
		select {
		case <-changed:
			return true
		case <-time.After(wait):
			return false
		}
	}
	settle := func() {
		for heard(900 * time.Millisecond) {
		}
	}
	write := func(rel string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, rel), []byte(time.Now().String()), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	settle() // the folders made above

	write("src/a.ts")
	if !heard(5 * time.Second) {
		t.Fatal("an edit went unnoticed")
	}
	settle()
	write(".git/index")
	if !heard(5 * time.Second) {
		t.Fatal("staging went unnoticed")
	}
	settle()
	write("node_modules/x.js")
	if heard(900 * time.Millisecond) {
		t.Fatal("told of tool output")
	}
}

func TestWatchedFoldersAreCapped(t *testing.T) {
	root := t.TempDir()
	first := filepath.Join(root, "first")
	Watch(first)
	for i := range maxWatchedFolders {
		p := filepath.Join(root, string(rune('a'+i%26))+string(rune('a'+i/26)))
		Watch(p)
		defer InvalidateFileCache(p)
	}
	fileCacheMu.Lock()
	_, kept := fileCache[first]
	n := len(fileCache)
	fileCacheMu.Unlock()
	if kept || n > maxWatchedFolders {
		t.Fatalf("first kept %v, %d watched", kept, n)
	}
}
