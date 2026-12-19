package fsx

import (
	"bufio"
	"bytes"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"sync"
	"time"

	"qterm/internal/shellenv"
)

// The rg the app ships (scripts/build-dmg.sh copies it into the bundle's
// helpers), so search and the file list are fast whether or not the user has
// ripgrep. In development it is where build/fetch-ripgrep.cjs leaves it.
var (
	bundledOnce sync.Once
	bundledRg   string
)

// bundledCandidates is swapped by tests.
var bundledCandidates = func() []string {
	name := "rg"
	if runtime.GOOS == "windows" {
		name = "rg.exe"
	}
	var out []string
	if exe, err := os.Executable(); err == nil {
		dir := filepath.Dir(exe)
		out = append(out,
			filepath.Join(dir, "helpers", name),
			filepath.Join(dir, "..", "Resources", "helpers", name),
		)
	}
	if wd, err := os.Getwd(); err == nil {
		out = append(out,
			filepath.Join(wd, "build", "native", name),
			filepath.Join(wd, "apps", "desktop", "build", "native", name),
		)
	}
	return out
}

func bundledRipgrep() string {
	bundledOnce.Do(func() {
		for _, p := range bundledCandidates() {
			if st, err := os.Stat(p); err == nil && !st.IsDir() && st.Mode()&0o111 != 0 {
				bundledRg = p
				return
			}
		}
	})
	return bundledRg
}

// ripgrepPath is the bundled rg, else the user's: on the app's PATH (merged
// with the login shell's at start), else on the folder's own shell PATH.
// Empty when there is none; callers fall back to the Go scan.
func ripgrepPath(dir string) string {
	if p := bundledRipgrep(); p != "" {
		return p
	}
	if p, err := exec.LookPath("rg"); err == nil {
		return p
	}
	return shellenv.LookPath("rg", dir)
}

const listFilesTimeout = 60 * time.Second

// ripgrepListFiles is every file under root, project-relative and sorted:
// dotfiles and symlinked files included, the .gitignore chain honoured even
// outside a git repo, nothing under a directory named in skip, at most
// maxFiles. One native walk instead of thousands of readdirs and ignore
// checks. ok is false when rg could not run, so the caller walks in Go.
func ripgrepListFiles(root string, skip map[string]struct{}, maxFiles int) ([]string, bool) {
	rg := ripgrepPath(root)
	if rg == "" {
		return nil, false
	}
	args := []string{
		"--files",
		"--hidden",
		// rg detects symlink loops; without this it skips symlinks entirely.
		"--follow",
		"--no-require-git",
		// Outside a repo rg would also read every .gitignore above the
		// project, ~/.gitignore included, and hide files the user sees.
		"--no-ignore-parent",
		"--no-config",
		"--no-messages",
		"--null",
	}
	dirs := make([]string, 0, len(skip))
	for d := range skip {
		dirs = append(dirs, d)
	}
	sort.Strings(dirs)
	for _, d := range dirs {
		// The trailing slash keeps these to directories, as in .gitignore.
		args = append(args, "--glob", "!"+d+"/")
	}
	ctx, cancel := context.WithTimeout(context.Background(), listFilesTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, rg, args...)
	cmd.Dir = root
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, false
	}
	if err := cmd.Start(); err != nil {
		return nil, false
	}
	files := make([]string, 0, 1024)
	sc := bufio.NewScanner(stdout)
	sc.Buffer(make([]byte, 64*1024), 1024*1024)
	sc.Split(splitNul)
	full := false
	for sc.Scan() {
		if len(files) >= maxFiles {
			full = true
			break
		}
		if p := sc.Text(); p != "" {
			files = append(files, filepath.ToSlash(p))
		}
	}
	if full {
		cancel()
	}
	err = cmd.Wait()
	if !full && err != nil {
		// 2 with nothing listed is rg failing outright (a flag an old rg
		// lacks, an unreadable root) rather than one unreadable folder.
		code := -1
		if ee, isExit := err.(*exec.ExitError); isExit {
			code = ee.ExitCode()
		}
		if ctx.Err() != nil || (code == 2 && len(files) == 0) || code < 0 {
			return nil, false
		}
	}
	sort.Strings(files)
	return files, true
}

func splitNul(data []byte, atEOF bool) (int, []byte, error) {
	if i := bytes.IndexByte(data, 0); i >= 0 {
		return i + 1, data[:i], nil
	}
	if atEOF && len(data) > 0 {
		return len(data), data, nil
	}
	return 0, nil, nil
}

// listProjectFiles is ripgrep's walk, else the Go walk.
func listProjectFiles(projectPath string, maxFiles int) []string {
	if files, ok := ripgrepListFiles(projectPath, skipDirsFor(projectPath), maxFiles); ok {
		return files
	}
	return walkProjectFiles(projectPath, maxFiles)
}
