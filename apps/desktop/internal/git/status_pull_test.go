package git

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseRenameKeepsOldPath(t *testing.T) {
	_, files := parseStatus("## main\nR  old/name.go -> new/name.go\n")
	if len(files) != 1 || files[0].Path != "new/name.go" || files[0].OldPath != "old/name.go" {
		t.Fatalf("files = %+v", files)
	}
}

func TestSnapshotListsFilesInsideNewFolders(t *testing.T) {
	gitAvail(t)
	dir := t.TempDir()
	gitCmd(t, dir, "init", "-b", "main")
	if err := os.MkdirAll(filepath.Join(dir, "pkg", "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"pkg/a.go", "pkg/sub/b.go"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	snap := LoadSnapshot(dir)
	got := map[string]bool{}
	for _, f := range snap.Files {
		got[f.Path] = true
	}
	if !got["pkg/a.go"] || !got["pkg/sub/b.go"] {
		t.Fatalf("files = %+v", snap.Files)
	}
}

// A branch made locally with origin/<branch> already published pulls by
// adopting that upstream.
func TestPullAdoptsMatchingUpstream(t *testing.T) {
	gitAvail(t)
	base := t.TempDir()
	remote := filepath.Join(base, "remote.git")
	gitCmd(t, base, "init", "--bare", "-b", "main", remote)
	seed := filepath.Join(base, "seed")
	gitCmd(t, base, "clone", remote, seed)
	if err := os.WriteFile(filepath.Join(seed, "a.txt"), []byte("one\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	gitCmd(t, seed, "add", ".")
	gitCmd(t, seed, "commit", "-m", "one")
	gitCmd(t, seed, "push", "origin", "HEAD:main")
	gitCmd(t, seed, "push", "origin", "HEAD:feature")

	work := filepath.Join(base, "work")
	gitCmd(t, base, "clone", remote, work)
	gitCmd(t, work, "checkout", "-b", "feature", "origin/main")
	gitCmd(t, work, "branch", "--unset-upstream")

	if err := os.WriteFile(filepath.Join(seed, "a.txt"), []byte("two\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	gitCmd(t, seed, "commit", "-am", "two")
	gitCmd(t, seed, "push", "origin", "HEAD:feature")
	gitCmd(t, work, "fetch")

	r := Pull(work)
	if !r.OK {
		t.Fatalf("pull: %+v", r)
	}
	if !strings.Contains(r.Stdout, "Tracking origin/feature") {
		t.Fatalf("stdout = %q", r.Stdout)
	}
	body, _ := os.ReadFile(filepath.Join(work, "a.txt"))
	if string(body) != "two\n" {
		t.Fatalf("a.txt = %q", body)
	}
}

func TestPullUnpublishedBranchSaysPushFirst(t *testing.T) {
	gitAvail(t)
	base := t.TempDir()
	remote := filepath.Join(base, "remote.git")
	gitCmd(t, base, "init", "--bare", "-b", "main", remote)
	work := filepath.Join(base, "work")
	gitCmd(t, base, "clone", remote, work)
	if err := os.WriteFile(filepath.Join(work, "a.txt"), []byte("one\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	gitCmd(t, work, "add", ".")
	gitCmd(t, work, "commit", "-m", "one")
	gitCmd(t, work, "push", "origin", "HEAD:main")
	gitCmd(t, work, "checkout", "-b", "local-only")

	r := Pull(work)
	if r.OK || !strings.Contains(r.Stderr, "Push it first") {
		t.Fatalf("pull: %+v", r)
	}
}
