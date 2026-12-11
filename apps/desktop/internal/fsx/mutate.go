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

func WriteFile(projectPath, relPath, content string) WriteResult {
	abs, ok := AbsInProject(projectPath, relPath)
	if !ok {
		return WriteResult{Error: "Path is outside the project root"}
	}
	return writeAbs(abs, content, projectPath)
}

func WriteAbsolute(rawPath, content string) WriteResult {
	return writeAbs(ExpandHome(rawPath), content, "")
}

func writeAbs(abs, content, projectPath string) WriteResult {
	if err := os.MkdirAll(filepath.Dir(abs), 0o755); err != nil {
		return WriteResult{Error: err.Error()}
	}
	if err := os.WriteFile(abs, []byte(content), 0o644); err != nil {
		return WriteResult{Error: err.Error()}
	}
	st, err := os.Stat(abs)
	if err != nil {
		return WriteResult{OK: true}
	}
	if projectPath != "" {
		MarkFileCacheStale(projectPath)
	}
	return WriteResult{OK: true, Size: st.Size(), MtimeMs: float64(st.ModTime().UnixMilli())}
}

func Rename(projectPath, fromRel, toRel string) MutateResult {
	from, ok1 := AbsInProject(projectPath, fromRel)
	to, ok2 := AbsInProject(projectPath, toRel)
	if !ok1 || !ok2 {
		return MutateResult{Error: "Path is outside the project root"}
	}
	if err := os.Rename(from, to); err != nil {
		return MutateResult{Error: err.Error()}
	}
	MarkFileCacheStale(projectPath)
	return MutateResult{OK: true, Path: CleanRel(toRel)}
}

func Delete(projectPath, rel string) MutateResult {
	abs, ok := AbsInProject(projectPath, rel)
	if !ok {
		return MutateResult{Error: "Path is outside the project root"}
	}
	if err := os.RemoveAll(abs); err != nil {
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
	rel = ToProjectRel(projectPath, to)
	if err := copyPath(from, to); err != nil {
		return MutateResult{Error: err.Error()}
	}
	MarkFileCacheStale(projectPath)
	return MutateResult{OK: true, Path: rel}
}

func ImportExternal(projectPath, parentPath, externalAbs string) MutateResult {
	src := ExpandHome(externalAbs)
	st, err := os.Stat(src)
	if err != nil {
		return MutateResult{Error: err.Error()}
	}
	if st.IsDir() {
		return MutateResult{Error: "Directories cannot be imported this way"}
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
	dst, err = ensureUnique(dst)
	if err != nil {
		return MutateResult{Error: err.Error()}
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

func copyPath(src, dst string) error {
	info, err := os.Stat(src)
	if err != nil {
		return err
	}
	if info.IsDir() {
		return copyDir(src, dst)
	}
	return copyFile(src, dst)
}

func copyFile(src, dst string) error {
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return err
	}
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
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
