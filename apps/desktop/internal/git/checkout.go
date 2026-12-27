package git

import (
	"os"
	"path/filepath"
	"strings"
)

// CheckoutOf is the root of the checkout folder is in, out of the ones the
// project at projectPath has: its own folder, or a worktree of its repository.
// False when folder is in neither. A worktree is named by its real path, as
// git itself lists it, whichever link folder went through. It reads what git keeps on disk rather than
// running git, since every file the user opens asks.
func CheckoutOf(projectPath, folder string) (string, bool) {
	if projectPath == "" || !filepath.IsAbs(folder) {
		return "", false
	}
	projectPath, folder = filepath.Clean(projectPath), filepath.Clean(folder)
	if folder == projectPath {
		return projectPath, true
	}
	// The project may be a folder further down its repository.
	own, _ := findRoot(projectPath)
	if root, err := findRoot(folder); err == nil && own != "" {
		if samePath(root, own) {
			return projectPath, true
		}
		if sameRepository(own, root) {
			return realPath(root), true
		}
	}
	// No repository, or one of its own kept inside the project.
	if inFolder(realPath(folder), realPath(projectPath)) {
		return projectPath, true
	}
	return "", false
}

// sameRepository reports whether root is another checkout of the repository
// own is one of. A folder can claim any repository in its .git file, so the
// repository has to know of the folder too.
func sameRepository(own, root string) bool {
	common, dir := commonDir(own), gitDir(root)
	if common == "" || dir == "" {
		return false
	}
	if samePath(dir, common) {
		return true // own is the worktree, root the main checkout
	}
	if !samePath(filepath.Dir(dir), filepath.Join(common, "worktrees")) {
		return false
	}
	back, err := os.ReadFile(filepath.Join(dir, "gitdir"))
	if err != nil {
		return false
	}
	return samePath(filepath.Dir(resolveIn(dir, string(back))), root)
}

// commonDir is where the repository root is a checkout of keeps what all its
// checkouts share.
func commonDir(root string) string {
	dir := gitDir(root)
	if dir == "" {
		return ""
	}
	shared, err := os.ReadFile(filepath.Join(dir, "commondir"))
	if err != nil {
		return dir
	}
	return resolveIn(dir, string(shared))
}

// resolveIn reads a path out of one of git's files, which may be relative to dir.
func resolveIn(dir, path string) string {
	path = strings.TrimSpace(path)
	if !filepath.IsAbs(path) {
		path = filepath.Join(dir, path)
	}
	return filepath.Clean(path)
}

// HasWorktrees reports whether the repository path is in has linked worktrees,
// without running git.
func HasWorktrees(path string) bool {
	root, err := findRoot(path)
	if err != nil {
		return false
	}
	common := commonDir(root)
	if common == "" {
		return false
	}
	linked, _ := os.ReadDir(filepath.Join(common, "worktrees"))
	return len(linked) > 0
}
