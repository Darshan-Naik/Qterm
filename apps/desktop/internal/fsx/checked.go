package fsx

import (
	"crypto/sha1"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sync"
	"syscall"
)

// Writing a file the user has been editing. An agent may have changed it since
// the editor read it, so every write says which version it was made from, and
// one made from anything but what is on disk right now is refused.

// Why a checked write was refused.
const (
	ReasonChanged = "changed"
	ReasonMissing = "missing"
)

// writeMu keeps the app's own writers out between a check and its write.
var writeMu sync.Mutex

// VersionOf names what a file holds.
func VersionOf(content []byte) string {
	sum := sha1.Sum(content)
	return hex.EncodeToString(sum[:])
}

// largeVersion tells a file too large to be read apart by its size and date.
func largeVersion(st os.FileInfo) string {
	return fmt.Sprintf("large:%d:%d", st.Size(), st.ModTime().UnixNano())
}

// A path under what is now a file is as gone as one that isn't there.
func isMissing(err error) bool {
	return errors.Is(err, fs.ErrNotExist) || errors.Is(err, syscall.ENOTDIR)
}

// versionOnDisk is "" when there is no file.
func versionOnDisk(abs string) (string, error) {
	st, err := os.Stat(abs)
	if isMissing(err) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	if st.IsDir() {
		return "", errors.New("Path is a directory")
	}
	if st.Size() > maxFileBytes {
		return largeVersion(st), nil
	}
	data, err := os.ReadFile(abs)
	if err != nil {
		return "", err
	}
	return VersionOf(data), nil
}

// TextRead is a small text file and its version: empty, with none, when it
// isn't there yet.
type TextRead struct {
	Text    string `json:"text"`
	Version string `json:"version"`
}

// ReadText reads a text file the app keeps or edits in place.
func ReadText(abs string) (TextRead, error) {
	data, err := os.ReadFile(abs)
	if isMissing(err) {
		return TextRead{}, nil
	}
	if err != nil {
		return TextRead{}, err
	}
	return TextRead{Text: string(data), Version: VersionOf(data)}, nil
}

// WriteChecked writes over the version the text was made from; "" for a file
// that wasn't there.
func WriteChecked(abs, content, expected string) WriteResult {
	return writeText(abs, content, &expected)
}

// WriteText writes a file whatever it holds now, as an agent would: an editor
// with it open notices.
func WriteText(abs, content string) WriteResult { return writeText(abs, content, nil) }

// writeText writes whatever is there now when expected is nil.
func writeText(abs, content string, expected *string) WriteResult {
	writeMu.Lock()
	defer writeMu.Unlock()
	next := VersionOf([]byte(content))
	if expected != nil {
		current, err := versionOnDisk(abs)
		if err != nil {
			return WriteResult{Error: err.Error()}
		}
		// Someone else already wrote exactly this.
		if current == next {
			return written(abs, next)
		}
		if current != *expected {
			if current == "" {
				return WriteResult{Reason: ReasonMissing, Error: "The file is no longer on disk."}
			}
			return WriteResult{Reason: ReasonChanged, Error: "The file changed on disk."}
		}
	}
	if err := os.MkdirAll(filepath.Dir(abs), 0o755); err != nil {
		return WriteResult{Error: err.Error()}
	}
	// In place: a rename would turn a link to the file into a copy of it.
	if err := os.WriteFile(abs, []byte(content), 0o644); err != nil {
		return WriteResult{Error: err.Error()}
	}
	return written(abs, next)
}

func written(abs, version string) WriteResult {
	out := WriteResult{OK: true, Version: version}
	if st, err := os.Stat(abs); err == nil {
		out.Size, out.MtimeMs = st.Size(), float64(st.ModTime().UnixMilli())
	}
	return out
}
