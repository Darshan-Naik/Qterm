package devtools

import (
	"strings"
	"testing"
)

type fake struct {
	has    map[string]bool
	fails  map[string]bool // "bin args" that fail
	output map[string]string
	files  map[string]string
}

func (f fake) env() Env {
	key := func(bin string, args []string) string { return strings.TrimSpace(bin + " " + strings.Join(args, " ")) }
	return Env{
		Has:    func(bin string) bool { return f.has[bin] },
		Runs:   func(_ string, bin string, args ...string) bool { return !f.fails[key(bin, args)] },
		Output: func(_ string, bin string, args ...string) string { return f.output[key(bin, args)] },
		Read:   func(p string) string { return f.files[p] },
		Darwin: true,
	}
}

func repo() map[string]string {
	return map[string]string{"git rev-parse --is-inside-work-tree": "true\n", "git remote -v": "origin git@github.com:a/b.git (fetch)"}
}

func TestNoGit(t *testing.T) {
	p := Check("/r", fake{fails: map[string]bool{"git --version": true}}.env())
	if len(p) != 1 || p[0].Tool != "git" || p[0].Fix.Command != "xcode-select --install" {
		t.Fatalf("got %+v", p)
	}
}

func TestGhMissingAndLFS(t *testing.T) {
	f := fake{
		has:    map[string]bool{"brew": true},
		fails:  map[string]bool{"git lfs version": true},
		output: repo(),
		files:  map[string]string{"/r/.gitattributes": "*.bin filter=lfs diff=lfs"},
	}
	p := Check("/r", f.env())
	if len(p) != 2 || p[0].Tool != "git-lfs" || !strings.Contains(p[0].Fix.Command, "brew install git-lfs") || p[1].Fix.Command != "brew install gh" {
		t.Fatalf("got %+v", p)
	}
}

func TestGhSignedOut(t *testing.T) {
	f := fake{has: map[string]bool{"gh": true}, fails: map[string]bool{"gh auth status": true}, output: repo()}
	p := Check("/r", f.env())
	if len(p) != 1 || p[0].Fix.Command != "gh auth login" {
		t.Fatalf("got %+v", p)
	}
}

func TestAllGood(t *testing.T) {
	f := fake{has: map[string]bool{"gh": true}, output: repo()}
	if p := Check("/r", f.env()); len(p) != 0 {
		t.Fatalf("got %+v", p)
	}
	if p := Check("/notrepo", fake{}.env()); len(p) != 0 {
		t.Fatalf("not a repo: %+v", p)
	}
}
