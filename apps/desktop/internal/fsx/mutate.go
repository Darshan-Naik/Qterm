package fsx

import (
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// WriteFile is WriteText for a project file.
func WriteFile(projectPath, relPath, content string) WriteResult {
	return writeInProject(projectPath, relPath, content, nil)
}

// WriteFileChecked writes a project file over the version it was made from.
func WriteFileChecked(projectPath, relPath, content, expected string) WriteResult {
	return writeInProject(projectPath, relPath, content, &expected)
}

// WriteAbsoluteChecked is WriteFileChecked for a file named by its full path.
func WriteAbsoluteChecked(rawPath, content, expected string) WriteResult {
	return WriteChecked(ExpandHome(rawPath), content, expected)
}

func writeInProject(projectPath, relPath, content string, expected *string) WriteResult {
	abs, ok := AbsInProject(projectPath, relPath)
	if !ok {
		return WriteResult{Error: "Path is outside the project root"}
	}
	res := writeText(abs, content, expected)
	if res.OK {
		MarkFileCacheStale(projectPath)
	}
	return res
}

// Rename renames or moves an entry inside the project. It never replaces an
// existing entry (os.Rename would, silently) and never moves a folder into
// itself. A case-only rename on a case-insensitive disk is the same file, so
// it is allowed through.
func Rename(projectPath, fromRel, toRel string) MutateResult {
	from, ok1 := AbsInProject(projectPath, fromRel)
	to, ok2 := AbsInProject(projectPath, toRel)
	if !ok1 || !ok2 || CleanRel(fromRel) == "" || CleanRel(toRel) == "" {
		return MutateResult{Error: "Path is outside the project root"}
	}
	if from == to {
		return MutateResult{OK: true, Path: CleanRel(toRel)}
	}
	if IsInside(from, to) {
		return MutateResult{Error: "Can't move a folder into itself"}
	}
	src, err := os.Lstat(from)
	if err != nil {
		return MutateResult{Error: err.Error()}
	}
	if dst, err := os.Lstat(to); err == nil && !os.SameFile(src, dst) {
		return MutateResult{Error: "Already exists"}
	}
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return MutateResult{Error: err.Error()}
	}
	if err := os.Rename(from, to); err != nil {
		return MutateResult{Error: err.Error()}
	}
	MarkFileCacheStale(projectPath)
	return MutateResult{OK: true, Path: CleanRel(toRel)}
}

// moveToTrash is swapped by tests, which must not fill the user's Trash.
var moveToTrash = trashPath

// Delete moves an entry to the Trash, where it can be brought back from.
func Delete(projectPath, rel string) MutateResult {
	abs, ok := AbsInProject(projectPath, rel)
	if !ok {
		return MutateResult{Error: "Path is outside the project root"}
	}
	if CleanRel(rel) == "" || abs == filepath.Clean(projectPath) {
		return MutateResult{Error: "Can't delete the project's own folder"}
	}
	if err := moveToTrash(abs); err != nil {
		return MutateResult{Error: err.Error()}
	}
	MarkFileCacheStale(projectPath)
	return MutateResult{OK: true, Path: CleanRel(rel)}
}

func CreateFile(projectPath, parentPath, name string) MutateResult {
	name = strings.TrimSpace(name)
	if name == "" || strings.ContainsAny(name, `/\`) {
		return MutateResult{Error: "Invalid file name"}
	}
	rel := name
	if CleanRel(parentPath) != "" {
		rel = CleanRel(parentPath) + "/" + name
	}
	abs, ok := AbsInProject(projectPath, rel)
	if !ok {
		return MutateResult{Error: "Path is outside the project root"}
	}
	if _, err := os.Stat(abs); err == nil {
		return MutateResult{Error: "Already exists"}
	}
	if err := os.MkdirAll(filepath.Dir(abs), 0o755); err != nil {
		return MutateResult{Error: err.Error()}
	}
	f, err := os.OpenFile(abs, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if err != nil {
		return MutateResult{Error: err.Error()}
	}
	_ = f.Close()
	MarkFileCacheStale(projectPath)
	return MutateResult{OK: true, Path: rel}
}

func CreateDir(projectPath, parentPath, name string) MutateResult {
	name = strings.TrimSpace(name)
	if name == "" || strings.ContainsAny(name, `/\`) {
		return MutateResult{Error: "Invalid folder name"}
	}
	rel := name
	if CleanRel(parentPath) != "" {
		rel = CleanRel(parentPath) + "/" + name
	}
	abs, ok := AbsInProject(projectPath, rel)
	if !ok {
		return MutateResult{Error: "Path is outside the project root"}
	}
	if _, err := os.Lstat(abs); err == nil {
		return MutateResult{Error: "Already exists"}
	}
	if err := os.MkdirAll(abs, 0o755); err != nil {
		return MutateResult{Error: err.Error()}
	}
	MarkFileCacheStale(projectPath)
	return MutateResult{OK: true, Path: rel}
}

func Copy(projectPath, fromRel, toParent, newName string) MutateResult {
	from, ok := AbsInProject(projectPath, fromRel)
	if !ok {
		return MutateResult{Error: "Path is outside the project root"}
	}
	name := strings.TrimSpace(newName)
	if name == "" {
		name = filepath.Base(from)
	}
	rel := name
	if CleanRel(toParent) != "" {
		rel = CleanRel(toParent) + "/" + name
	}
	to, ok := AbsInProject(projectPath, rel)
	if !ok {
		return MutateResult{Error: "Path is outside the project root"}
	}
	to, err := ensureUnique(to)
	if err != nil {
		return MutateResult{Error: err.Error()}
	}
	if IsInside(from, to) {
		return MutateResult{Error: "Can't copy a folder into itself"}
	}
	rel = ToProjectRel(projectPath, to)
	if err := copyPath(from, to); err != nil {
		return MutateResult{Error: err.Error()}
	}
	MarkFileCacheStale(projectPath)
	return MutateResult{OK: true, Path: rel}
}

func ImportExternal(projectPath, parentPath, externalAbs string) MutateResult {
	src := ExpandHome(externalAbs)
	if !filepath.IsAbs(src) {
		return MutateResult{Error: "Path must be absolute"}
	}
	if _, err := os.Stat(src); err != nil {
		return MutateResult{Error: err.Error()}
	}
	name := filepath.Base(src)
	rel := name
	if CleanRel(parentPath) != "" {
		rel = CleanRel(parentPath) + "/" + name
	}
	dst, ok := AbsInProject(projectPath, rel)
	if !ok {
		return MutateResult{Error: "Path is outside the project root"}
	}
	dst, err := ensureUnique(dst)
	if err != nil {
		return MutateResult{Error: err.Error()}
	}
	// A folder dropped into one of its own subfolders would copy forever.
	if IsInside(src, dst) {
		return MutateResult{Error: "Can't copy a folder into itself"}
	}
	if err := copyPath(src, dst); err != nil {
		return MutateResult{Error: err.Error()}
	}
	MarkFileCacheStale(projectPath)
	return MutateResult{OK: true, Path: ToProjectRel(projectPath, dst)}
}

func Reveal(projectPath, rel string) MutateResult {
	abs, ok := AbsInProject(projectPath, rel)
	if !ok {
		return MutateResult{Error: "Path is outside the project root"}
	}
	return RevealAbsolute(abs)
}

func RevealAbsolute(rawPath string) MutateResult {
	abs := ExpandHome(rawPath)
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", "-R", abs)
	case "windows":
		cmd = exec.Command("explorer", "/select,", abs)
	default:
		cmd = exec.Command("xdg-open", filepath.Dir(abs))
	}
	if err := cmd.Start(); err != nil {
		return MutateResult{Error: err.Error()}
	}
	go func() { _ = cmd.Wait() }()
	return MutateResult{OK: true, Path: abs}
}

func ensureUnique(target string) (string, error) {
	if _, err := os.Stat(target); err != nil {
		if os.IsNotExist(err) {
			return target, nil
		}
		return "", err
	}
	dir := filepath.Dir(target)
	ext := filepath.Ext(target)
	stem := strings.TrimSuffix(filepath.Base(target), ext)
	for n := 2; n < 1000; n++ {
		candidate := filepath.Join(dir, fmt.Sprintf("%s %d%s", stem, n, ext))
		if _, err := os.Stat(candidate); os.IsNotExist(err) {
			return candidate, nil
		}
	}
	return "", fmt.Errorf("could not find a free name")
}

// copyPath copies a file or folder. Symlinks are copied as links, so a link
// that points back up the tree can't send a folder copy round in circles.
func copyPath(src, dst string) error {
	info, err := os.Lstat(src)
	if err != nil {
		return err
	}
	switch {
	case info.Mode()&os.ModeSymlink != 0:
		target, err := os.Readlink(src)
		if err != nil {
			return err
		}
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return err
		}
		return os.Symlink(target, dst)
	case info.IsDir():
		return copyDir(src, dst)
	}
	return copyFile(src, dst, info.Mode().Perm())
}

func copyFile(src, dst string, perm os.FileMode) error {
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return err
	}
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	if perm == 0 {
		perm = 0o644
	}
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, perm)
	if err != nil {
		return err
	}
	defer out.Close()
	_, err = io.Copy(out, in)
	return err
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
		from := filepath.Join(src, e.Name())
		to := filepath.Join(dst, e.Name())
		if err := copyPath(from, to); err != nil {
			return err
		}
	}
	return nil
}
