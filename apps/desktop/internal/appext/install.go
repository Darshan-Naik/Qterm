package appext

import (
	"archive/zip"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

// Staged is an unpacked extension waiting to be committed.
type Staged struct {
	Root    string
	staging string
}

// Discard removes the staging folder.
func (s *Staged) Discard() error {
	if s == nil || s.staging == "" {
		return nil
	}
	err := os.RemoveAll(s.staging)
	s.staging = ""
	return err
}

// ManifestRoot finds the folder that holds qterm-extension.json.
func ManifestRoot(dir string) (string, error) {
	if _, err := os.Stat(filepath.Join(dir, ManifestFileName)); err == nil {
		return dir, nil
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return "", err
	}
	var dirs []string
	for _, e := range entries {
		if e.IsDir() && !strings.HasPrefix(e.Name(), ".") && e.Name() != "__MACOSX" {
			dirs = append(dirs, e.Name())
		}
	}
	if len(dirs) == 1 {
		candidate := filepath.Join(dir, dirs[0])
		if _, err := os.Stat(filepath.Join(candidate, ManifestFileName)); err == nil {
			return candidate, nil
		}
	}
	return "", fmt.Errorf("No %s was found in it.", ManifestFileName)
}

func newStaging(dataDir string) (string, error) {
	root := ExtensionsDir(dataDir)
	if err := os.MkdirAll(root, 0o755); err != nil {
		return "", err
	}
	return os.MkdirTemp(root, ".incoming-")
}

// StageZip unpacks a zip archive into a staging folder (path-traversal safe).
func StageZip(dataDir, archive string) (*Staged, error) {
	staging, err := newStaging(dataDir)
	if err != nil {
		return nil, err
	}
	staged := &Staged{staging: staging}
	if err := unzipSafe(archive, staging); err != nil {
		_ = staged.Discard()
		return nil, err
	}
	root, err := ManifestRoot(staging)
	if err != nil {
		_ = staged.Discard()
		return nil, err
	}
	staged.Root = root
	return staged, nil
}

// StageFolder copies a folder into staging.
func StageFolder(dataDir, folder string) (*Staged, error) {
	source, err := ManifestRoot(folder)
	if err != nil {
		return nil, err
	}
	staging, err := newStaging(dataDir)
	if err != nil {
		return nil, err
	}
	staged := &Staged{staging: staging, Root: staging}
	if err := copyTree(source, staging); err != nil {
		_ = staged.Discard()
		return nil, err
	}
	return staged, nil
}

// CommitStaged moves a staged extension into extensions/<id>.
func CommitStaged(dataDir string, staged *Staged, id string) (string, error) {
	dir := filepath.Join(ExtensionsDir(dataDir), id)
	_ = os.RemoveAll(dir)
	if err := os.Rename(staged.Root, dir); err != nil {
		// Cross-device: copy then remove.
		if err := copyTree(staged.Root, dir); err != nil {
			return "", err
		}
		_ = os.RemoveAll(staged.Root)
	}
	_ = staged.Discard()
	return dir, nil
}

// UninstallDir removes an installed extension folder (not builtins or links).
func UninstallDir(dataDir, id string) error {
	return os.RemoveAll(filepath.Join(ExtensionsDir(dataDir), id))
}

// ClearStaging removes leftover .incoming-* folders.
func ClearStaging(dataDir string) {
	root := ExtensionsDir(dataDir)
	entries, err := os.ReadDir(root)
	if err != nil {
		return
	}
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), ".incoming-") {
			_ = os.RemoveAll(filepath.Join(root, e.Name()))
		}
	}
}

func unzipSafe(archive, dest string) error {
	r, err := zip.OpenReader(archive)
	if err != nil {
		return err
	}
	defer r.Close()

	destAbs, err := filepath.Abs(dest)
	if err != nil {
		return err
	}
	for _, f := range r.File {
		name := filepath.Clean(f.Name)
		if filepath.IsAbs(name) || name == ".." || strings.HasPrefix(name, ".."+string(os.PathSeparator)) {
			return fmt.Errorf("The extension's archive holds a path outside itself.")
		}
		target := filepath.Join(destAbs, name)
		rel, err := filepath.Rel(destAbs, target)
		if err != nil || strings.HasPrefix(rel, "..") {
			return fmt.Errorf("The extension's archive holds a path outside itself.")
		}
		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(target, 0o755); err != nil {
				return err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		out, err := os.OpenFile(target, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, f.Mode())
		if err != nil {
			rc.Close()
			return err
		}
		_, copyErr := io.Copy(out, rc)
		closeErr := out.Close()
		rc.Close()
		if copyErr != nil {
			return copyErr
		}
		if closeErr != nil {
			return closeErr
		}
	}
	return nil
}

func copyTree(src, dst string) error {
	return filepath.Walk(src, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}
		if rel == "." {
			return os.MkdirAll(dst, 0o755)
		}
		// Skip bulky / useless trees.
		slash := filepath.ToSlash(rel)
		if slash == ".git" || strings.HasPrefix(slash, ".git/") ||
			slash == "node_modules/.cache" || strings.HasPrefix(slash, "node_modules/.cache/") ||
			strings.HasSuffix(slash, ".DS_Store") {
			if info.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		target := filepath.Join(dst, rel)
		if info.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		if info.Mode()&os.ModeSymlink != 0 {
			// Dereference: write the content, never a link out of the tree.
			data, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
				return err
			}
			return os.WriteFile(target, data, 0o644)
		}
		in, err := os.Open(path)
		if err != nil {
			return err
		}
		defer in.Close()
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		out, err := os.OpenFile(target, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, info.Mode())
		if err != nil {
			return err
		}
		_, copyErr := io.Copy(out, in)
		closeErr := out.Close()
		if copyErr != nil {
			return copyErr
		}
		return closeErr
	})
}
