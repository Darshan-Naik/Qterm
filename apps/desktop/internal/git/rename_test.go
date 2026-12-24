package git

import (
	"os"
	"path/filepath"
	"testing"
)

func renamedRepo(t *testing.T) string {
	t.Helper()
	gitAvail(t)
	dir := t.TempDir()
	gitCmd(t, dir, "init", "-b", "main")
	if err := os.WriteFile(filepath.Join(dir, "old.txt"), []byte("one\ntwo\nthree\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	gitCmd(t, dir, "add", ".")
	gitCmd(t, dir, "commit", "-m", "one")
	gitCmd(t, dir, "mv", "old.txt", "new.txt")
	return dir
}

func TestUnstageRenameLeavesNothingStaged(t *testing.T) {
	dir := renamedRepo(t)
	if r := UnstagePaths(dir, []string{"new.txt"}); !r.OK {
		t.Fatalf("unstage: %+v", r)
	}
	for _, f := range LoadSnapshot(dir).Files {
		if f.Staged {
			t.Fatalf("still staged: %+v", f)
		}
	}
}

func TestDiscardStagedRenameBringsTheFileBack(t *testing.T) {
	dir := renamedRepo(t)
	if r := DiscardPaths(dir, []string{"new.txt"}, true); !r.OK {
		t.Fatalf("discard: %+v", r)
	}
	if files := LoadSnapshot(dir).Files; len(files) != 0 {
		t.Fatalf("left over: %+v", files)
	}
	if _, err := os.Stat(filepath.Join(dir, "old.txt")); err != nil {
		t.Fatal("old.txt is gone")
	}
}

func TestUnstageBeforeTheFirstCommit(t *testing.T) {
	gitAvail(t)
	dir := t.TempDir()
	gitCmd(t, dir, "init", "-b", "main")
	for _, name := range []string{"a.txt", "b.txt"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	gitCmd(t, dir, "add", ".")
	if r := UnstagePaths(dir, []string{"a.txt"}); !r.OK {
		t.Fatalf("unstage: %+v", r)
	}
	snap := LoadSnapshot(dir)
	if snap.Head != "" || snap.HasRemote {
		t.Fatalf("snapshot: %+v", snap)
	}
	for _, f := range snap.Files {
		if f.Staged != (f.Path == "b.txt") {
			t.Fatalf("files: %+v", snap.Files)
		}
	}
	if r := UnstageAll(dir); !r.OK {
		t.Fatalf("unstage all: %+v", r)
	}
}
