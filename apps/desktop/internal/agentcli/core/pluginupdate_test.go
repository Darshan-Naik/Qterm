package core

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestVersionNewer(t *testing.T) {
	cases := []struct {
		latest, current string
		want            bool
	}{
		{"1.2.0", "1.1.9", true},
		{"1.10.0", "1.9.0", true},
		{"1.1.0", "1.2.0", false},
		{"1.2", "1.2.0", false},
		{"v2.0.0", "2.0.0", false},
		{"main-abc", "main-def", true},
	}
	for _, c := range cases {
		if got := VersionNewer(c.latest, c.current); got != c.want {
			t.Errorf("VersionNewer(%q, %q) = %v", c.latest, c.current, got)
		}
	}
	if ComparableVersion("unknown") || ComparableVersion(" ") || !ComparableVersion("1.0.0") {
		t.Fatal("ComparableVersion")
	}
}

func runGit(t *testing.T, dir string, args ...string) {
	t.Helper()
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "GIT_AUTHOR_NAME=t", "GIT_AUTHOR_EMAIL=t@example.com", "GIT_COMMITTER_NAME=t", "GIT_COMMITTER_EMAIL=t@example.com")
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, out)
	}
}

func TestMarketplaceReaderSeesUpstream(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git not installed")
	}
	base := t.TempDir()
	origin := filepath.Join(base, "origin.git")
	runGit(t, base, "init", "--bare", "-q", "-b", "main", origin)
	author := filepath.Join(base, "author")
	runGit(t, base, "clone", "-q", origin, author)
	write := func(v string) {
		if err := os.WriteFile(filepath.Join(author, "v.txt"), []byte(v), 0o644); err != nil {
			t.Fatal(err)
		}
		runGit(t, author, "add", ".")
		runGit(t, author, "commit", "-q", "-m", v)
		runGit(t, author, "push", "-q", "origin", "HEAD:main")
	}
	write("1")
	snapshot := filepath.Join(base, "snapshot")
	runGit(t, base, "clone", "-q", origin, snapshot)
	write("2")

	if got := string(MarketplaceReader(snapshot)("v.txt")); got != "2" {
		t.Fatalf("read %q at upstream, want 2", got)
	}
	if b, _ := os.ReadFile(filepath.Join(snapshot, "v.txt")); string(b) != "1" {
		t.Fatalf("checkout moved to %q", b)
	}

	plain := t.TempDir()
	if err := os.WriteFile(filepath.Join(plain, "v.txt"), []byte("disk"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := string(MarketplaceReader(plain)("./v.txt")); got != "disk" {
		t.Fatalf("plain folder read %q", got)
	}
}
