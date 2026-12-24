package git

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

const (
	WorktreeIncludeFile = ".worktreeinclude"
	maxIncludeBytes     = 256 * 1024
	maxIncludeEntries   = 200
)

// CopyWorktreeIncludes copies ignored paths listed in .worktreeinclude from
// the main checkout into a new worktree. Tracked paths and existing
// destinations are skipped. Failures are non-fatal.
func CopyWorktreeIncludes(rootPath, worktreePath string) []string {
	raw, err := readIncludeFile(rootPath)
	if err != nil {
		return nil
	}
	copied := make([]string, 0)
	for _, entry := range parsePathList(raw) {
		src := filepath.Join(rootPath, entry)
		if _, err := os.Stat(src); err != nil {
			continue
		}
		if !isIgnored(rootPath, entry) {
			continue
		}
		dst := filepath.Join(worktreePath, entry)
		if err := copyPath(src, dst); err != nil {
			continue
		}
		copied = append(copied, entry)
	}
	return copied
}

// LinkWorktreeShared symlinks ignored shared folders (e.g. node_modules)
// from the main checkout into a new worktree.
func LinkWorktreeShared(rootPath, worktreePath, list string) []string {
	if strings.TrimSpace(list) == "" {
		return nil
	}
	linked := make([]string, 0)
	for _, entry := range parsePathList(list) {
		src := filepath.Join(rootPath, entry)
		if _, err := os.Stat(src); err != nil {
			continue
		}
		if !isIgnored(rootPath, entry) {
			continue
		}
		dst := filepath.Join(worktreePath, entry)
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			continue
		}
		if err := os.Symlink(src, dst); err != nil {
			continue
		}
		linked = append(linked, entry)
	}
	return linked
}

// PrepareSetupCommand writes a setup script under the shared git dir and
// returns a bash command the frontend can run in a terminal. Empty when the
// project has no setup script.
func PrepareSetupCommand(rootPath, worktreePath, branch, script string) (string, error) {
	return prepareWorktreeScript(rootPath, worktreePath, branch, script, "worktree-setup.sh")
}

// PrepareCleanupCommand writes a cleanup script and returns a bash command.
// Runs before a linked worktree is removed.
func PrepareCleanupCommand(rootPath, worktreePath, branch, script string) (string, error) {
	return prepareWorktreeScript(rootPath, worktreePath, branch, script, "worktree-cleanup.sh")
}

func prepareWorktreeScript(rootPath, worktreePath, branch, script, filename string) (string, error) {
	script = strings.TrimSpace(script)
	if script == "" {
		return "", nil
	}
	dir, err := scriptDir(rootPath)
	if err != nil {
		return "", err
	}
	file := filepath.Join(dir, filename)
	body := fmt.Sprintf(
		"set -e\nexport QTERM_ROOT_PATH=%s\nexport QTERM_WORKTREE_PATH=%s\nexport QTERM_WORKTREE_BRANCH=%s\n\n%s\n",
		shellQuote(rootPath),
		shellQuote(worktreePath),
		shellQuote(branch),
		script,
	)
	if err := os.WriteFile(file, []byte(body), 0o700); err != nil {
		return "", err
	}
	return "/bin/bash " + shellQuote(file), nil
}

func readIncludeFile(rootPath string) (string, error) {
	path := filepath.Join(rootPath, WorktreeIncludeFile)
	info, err := os.Stat(path)
	if err != nil {
		return "", err
	}
	if info.Size() > maxIncludeBytes {
		return "", fmt.Errorf("include file too large")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	return string(data), nil
}

func parsePathList(raw string) []string {
	seen := map[string]struct{}{}
	out := make([]string, 0)
	for _, line := range strings.Split(raw, "\n") {
		entry := strings.TrimSpace(line)
		if entry == "" || strings.HasPrefix(entry, "#") || strings.HasPrefix(entry, "!") {
			continue
		}
		if strings.ContainsAny(entry, "*?[") || filepath.IsAbs(entry) {
			continue
		}
		clean := filepath.Clean(strings.TrimRight(entry, `/\`))
		if clean == "" || clean == "." || strings.HasPrefix(clean, "..") {
			continue
		}
		for _, part := range strings.Split(clean, string(filepath.Separator)) {
			if part == ".git" {
				clean = ""
				break
			}
		}
		if clean == "" {
			continue
		}
		if _, ok := seen[clean]; ok {
			continue
		}
		seen[clean] = struct{}{}
		out = append(out, clean)
		if len(out) >= maxIncludeEntries {
			break
		}
	}
	return out
}

func isIgnored(root, entry string) bool {
	_, _, err := runRead(root, timeoutQuick, "check-ignore", "-q", "--", entry)
	return err == nil
}

func copyPath(src, dst string) error {
	info, err := os.Lstat(src)
	if err != nil {
		return err
	}
	if info.IsDir() {
		return copyDir(src, dst)
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return err
	}
	if _, err := os.Lstat(dst); err == nil {
		return nil
	}
	if info.Mode()&os.ModeSymlink != 0 {
		target, err := os.Readlink(src)
		if err != nil {
			return err
		}
		return os.Symlink(target, dst)
	}
	if !info.Mode().IsRegular() {
		return nil // a socket or pipe someone left there
	}
	if cloneFile(src, dst) {
		return nil
	}
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_EXCL, info.Mode().Perm())
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		return err
	}
	return out.Close()
}

func copyDir(src, dst string) error {
	if err := os.MkdirAll(dst, 0o755); err != nil {
		return err
	}
	entries, err := os.ReadDir(src)
	if err != nil {
		return err
	}
	for _, e := range entries {
		if err := copyPath(filepath.Join(src, e.Name()), filepath.Join(dst, e.Name())); err != nil {
			return err
		}
	}
	return nil
}

func scriptDir(rootPath string) (string, error) {
	out, _, err := runRead(rootPath, timeoutQuick, "rev-parse", "--absolute-git-dir")
	base := filepath.Join(os.TempDir(), "qterm-scripts")
	if err == nil {
		if dir := strings.TrimSpace(out); dir != "" {
			base = filepath.Join(dir, "qterm")
		}
	}
	if err := os.MkdirAll(base, 0o755); err != nil {
		return "", err
	}
	return base, nil
}

func shellQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}
