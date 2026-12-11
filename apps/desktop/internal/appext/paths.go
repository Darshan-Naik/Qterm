package appext

import (
	"io/fs"
	"os"
	"path/filepath"
)

// ExtensionsDir is where user-installed extensions are copied.
func ExtensionsDir(dataDir string) string {
	return filepath.Join(dataDir, "app-extensions")
}

// DataDir is where per-extension storage JSON lives.
func DataDir(dataDir string) string {
	return filepath.Join(dataDir, "app-extension-data")
}

// BuiltinDir returns the directory of shipped extensions.
// Prefer an extracted filesystem copy under dataDir; fall back to builtinRoot.
func BuiltinDir(dataDir, builtinRoot string) string {
	extracted := filepath.Join(dataDir, "app-extension-builtins")
	if st, err := os.Stat(extracted); err == nil && st.IsDir() {
		return extracted
	}
	if builtinRoot != "" {
		return builtinRoot
	}
	return extracted
}

// EnsureDirs creates extensions and data directories.
func EnsureDirs(dataDir string) error {
	for _, dir := range []string{ExtensionsDir(dataDir), DataDir(dataDir)} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
	}
	return nil
}

// ExtractBuiltins copies the embedded builtins tree into dataDir/app-extension-builtins
// when that folder is missing or empty. Accepts either the package embed root
// (paths under "builtins/...") or an already-subbed builtins FS.
func ExtractBuiltins(dataDir string, src fs.FS) (string, error) {
	dest := filepath.Join(dataDir, "app-extension-builtins")
	if hasBuiltinManifests(dest) {
		return dest, nil
	}
	if err := os.MkdirAll(dest, 0o755); err != nil {
		return "", err
	}
	// Prefer the builtins/ subdirectory when present (go:embed all:builtins).
	if sub, err := fs.Sub(src, "builtins"); err == nil {
		if _, err := fs.Stat(sub, "."); err == nil {
			if entries, err := fs.ReadDir(sub, "."); err == nil && len(entries) > 0 {
				src = sub
			}
		}
	}
	err := fs.WalkDir(src, ".", func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if path == "." {
			return nil
		}
		target := filepath.Join(dest, filepath.FromSlash(path))
		if d.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		data, err := fs.ReadFile(src, path)
		if err != nil {
			return err
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		return os.WriteFile(target, data, 0o644)
	})
	if err != nil {
		return "", err
	}
	return dest, nil
}

func hasBuiltinManifests(dir string) bool {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return false
	}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		if _, err := os.Stat(filepath.Join(dir, e.Name(), ManifestFileName)); err == nil {
			return true
		}
	}
	return false
}
