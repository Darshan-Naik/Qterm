package git

import (
	"os"
	"path/filepath"
	"testing"
)

// A file with a staged edit and a later unstaged edit.
func partlyStagedRepo(t *testing.T) (dir, file string) {
	t.Helper()
	gitAvail(t)
	dir = t.TempDir()
	gitCmd(t, dir, "init", "-b", "main")
	file = filepath.Join(dir, "a.txt")
	write := func(body string) {
		if err := os.WriteFile(file, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("base\n")
	gitCmd(t, dir, "add", "a.txt")
	gitCmd(t, dir, "commit", "-m", "base")
	write("staged\n")
	gitCmd(t, dir, "add", "a.txt")
	write("unstaged\n")
	return dir, file
}

func readBody(t *testing.T, file string) string {
	t.Helper()
	b, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestDiscardFromChangesKeepsStaged(t *testing.T) {
	dir, file := partlyStagedRepo(t)
	if r := Discard(dir, "a.txt", false); !r.OK {
		t.Fatalf("discard: %+v", r)
	}
	if got := readBody(t, file); got != "staged\n" {
		t.Fatalf("worktree = %q, want the staged version", got)
	}
}

func TestDiscardFromStagedResetsToHead(t *testing.T) {
	dir, file := partlyStagedRepo(t)
	if r := Discard(dir, "a.txt", true); !r.OK {
		t.Fatalf("discard: %+v", r)
	}
	if got := readBody(t, file); got != "base\n" {
		t.Fatalf("worktree = %q, want HEAD", got)
	}
}

func TestDiscardAllKeepsStaged(t *testing.T) {
	dir, file := partlyStagedRepo(t)
	if err := os.WriteFile(filepath.Join(dir, "new.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if r := DiscardAll(dir); !r.OK {
		t.Fatalf("discard all: %+v", r)
	}
	if got := readBody(t, file); got != "staged\n" {
		t.Fatalf("worktree = %q, want the staged version", got)
	}
	if _, err := os.Stat(filepath.Join(dir, "new.txt")); !os.IsNotExist(err) {
		t.Fatal("untracked file should be removed")
	}
}
