package jsonc

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
)

// ReadFile decodes the file at path into v. A missing or empty file leaves v
// alone.
func ReadFile(path string, v any) error {
	src, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return Unmarshal(src, v)
}

// EditFile rewrites the file at path with what edit returns, in one step so a
// reader never sees half of it. A missing file is edited from empty. Links
// are followed and the file keeps its permissions; a new one is private to
// the user, since these files often hold keys.
func EditFile(path string, edit func(src []byte) ([]byte, error)) error {
	if real, err := filepath.EvalSymlinks(path); err == nil {
		path = real
	}
	mode := fs.FileMode(0o600)
	if st, err := os.Stat(path); err == nil {
		mode = st.Mode().Perm()
	}
	src, err := os.ReadFile(path)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	out, err := edit(src)
	if err != nil {
		return err
	}
	if string(out) == string(src) {
		return nil
	}
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".edit-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(out); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Chmod(tmp.Name(), mode); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}
