package git

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseRenameKeepsOldPath(t *testing.T) {
	_, files := parseStatus("## main\x00R  new/name.go\x00old/name.go\x00 M a.go\x00")
	if len(files) != 2 || files[0].Path != "new/name.go" || files[0].OldPath != "old/name.go" {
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

// Names git would otherwise escape reach the panel as they are on disk, and
// every action takes them back.
func TestUnusualFileNames(t *testing.T) {
	gitAvail(t)
	dir := t.TempDir()
	gitCmd(t, dir, "init", "-b", "main")
	// A user's own diff settings must not change what is parsed.
	gitCmd(t, dir, "config", "diff.noprefix", "true")
	names := []string{"café.txt", "a \"b\" -> c.txt", "日本/語.txt"}
	for _, name := range names {
		p := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte("x\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if r := StagePaths(dir, names); !r.OK {
		t.Fatalf("stage: %+v", r)
	}
	got := map[string]bool{}
	for _, f := range LoadSnapshot(dir).Files {
		got[f.Path] = f.Staged
	}
	for _, name := range names {
		if !got[name] {
			t.Fatalf("%q not staged: %v", name, got)
		}
	}
	gitCmd(t, dir, "commit", "-m", "one")
	if err := os.WriteFile(filepath.Join(dir, "café.txt"), []byte("y\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	d := GetReviewDiff(dir, ReviewScope{Kind: "uncommitted"})
	if !strings.Contains(d.Patch, "+++ b/café.txt") {
		t.Fatalf("patch = %s", d.Patch)
	}
}
