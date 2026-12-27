package git

import (
	"os"
	"path/filepath"
	"testing"
)

func TestCheckoutOf(t *testing.T) {
	root, wt := worktreeRepo(t)
	mkdir := func(parts ...string) string {
		t.Helper()
		dir := filepath.Join(parts...)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		return dir
	}
	sub, wtSub := mkdir(root, "apps", "web"), mkdir(wt, "apps", "web")
	outside := mkdir(t.TempDir(), "by-hand")
	gitCmd(t, root, "worktree", "add", filepath.Join(outside, "far"), "-b", "far")
	far := filepath.Join(outside, "far")

	nested := mkdir(root, "vendor", "lib")
	gitCmd(t, nested, "init", "-b", "main")
	other := t.TempDir()
	gitCmd(t, other, "init", "-b", "main")
	plain, plainSub := t.TempDir(), ""
	plainSub = mkdir(plain, "notes")

	// Says it is a worktree of the project, which the project knows nothing of.
	impostor := t.TempDir()
	pointer, err := os.ReadFile(filepath.Join(wt, ".git"))
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(impostor, ".git"), pointer, 0o644); err != nil {
		t.Fatal(err)
	}

	link := filepath.Join(t.TempDir(), "link")
	if err := os.Symlink(wt, link); err != nil {
		t.Fatal(err)
	}

	for _, c := range []struct {
		name, project, folder, want string
	}{
		{"its own folder", root, root, root},
		{"spelled with a slash", root, root + "/", root},
		{"a folder in it", root, sub, root},
		{"a worktree", root, wt, realPath(wt)},
		{"a worktree by way of a link", root, link, realPath(wt)},
		{"a folder in a worktree", root, wtSub, realPath(wt)},
		{"a worktree kept elsewhere", root, far, realPath(far)},
		{"a worktree of a project further down", sub, wt, realPath(wt)},
		{"above a project further down", sub, root, sub},
		{"the main checkout, from a worktree", wt, root, realPath(root)},
		{"a sibling worktree", wt, far, realPath(far)},
		{"a repository inside it", root, nested, root},
		{"a plain project", plain, plainSub, plain},
		{"another repository", root, other, ""},
		{"no repository", root, plain, ""},
		{"a folder claiming to be a worktree", root, impostor, ""},
		{"a relative folder", root, "apps/web", ""},
	} {
		got, ok := CheckoutOf(c.project, c.folder)
		if got != c.want || ok != (c.want != "") {
			t.Errorf("%s: got %q %v, want %q", c.name, got, ok, c.want)
		}
	}
}

func TestHasWorktrees(t *testing.T) {
	root, wt := worktreeRepo(t)
	if !HasWorktrees(root) || !HasWorktrees(wt) {
		t.Fatal("its worktree went unseen")
	}
	bare := t.TempDir()
	if HasWorktrees(bare) {
		t.Fatal("a plain folder has none")
	}
	gitCmd(t, bare, "init", "-b", "main")
	if HasWorktrees(bare) {
		t.Fatal("a new repository has none")
	}
}
