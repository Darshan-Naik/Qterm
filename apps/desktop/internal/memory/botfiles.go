package memory

import (
	"bytes"
	"cmp"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"unicode/utf8"
)

// Every file in a bot's own folder: MEMORY.md, its notes, and anything else it
// wrote in its working directory. Shown to the user, so none of what a bot goes
// by stays hidden on disk.

// BotFileKind is what a file in a bot's folder is to the bot.
type BotFileKind string

const (
	BotFileMemory BotFileKind = "memory"
	// BotFileNote is a named note, listed in the bot's instructions.
	BotFileNote  BotFileKind = "note"
	BotFileOther BotFileKind = "file"
)

const (
	botFileMaxDepth     = 4
	botFilePreviewBytes = 64 << 10
	firstLineChars      = 120
)

// BotFile is one file in a bot's folder.
type BotFile struct {
	// RelPath is the path inside the folder, with forward slashes.
	RelPath string `json:"relPath"`
	Path    string `json:"path"`
	// Name is how it is shown: a note's name, else the path.
	Name      string      `json:"name"`
	Kind      BotFileKind `json:"kind"`
	FirstLine string      `json:"firstLine"`
	Size      int64       `json:"size"`
}

// BotFolder is a bot's folder and what is in it.
type BotFolder struct {
	Dir string `json:"dir"`
	// MemoryPath is where MEMORY.md is, or will be.
	MemoryPath string    `json:"memoryPath"`
	Files      []BotFile `json:"files"`
}

var botFileOrder = map[BotFileKind]int{BotFileMemory: 0, BotFileNote: 1, BotFileOther: 2}

// ListBotFiles reads a bot's folder: its memory first, then notes, then the
// rest by path. Hidden files and very deep ones are left out.
func ListBotFiles(dataDir, botID string) BotFolder {
	dir := botDir(dataDir, botID)
	out := BotFolder{Dir: dir, MemoryPath: filepath.Join(dir, botMemoryFile), Files: []BotFile{}}
	_ = filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if path == dir {
			return nil
		}
		rel, _ := filepath.Rel(dir, path)
		if strings.HasPrefix(d.Name(), ".") || d.Name() == "node_modules" ||
			strings.Count(rel, string(filepath.Separator)) > botFileMaxDepth {
			if d.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if d.Type().IsRegular() {
			if f, ok := botFileAt(dir, path); ok {
				out.Files = append(out.Files, f)
			}
		}
		return nil
	})
	slices.SortFunc(out.Files, func(a, b BotFile) int {
		return cmp.Or(cmp.Compare(botFileOrder[a.Kind], botFileOrder[b.Kind]), cmp.Compare(a.RelPath, b.RelPath))
	})
	return out
}

func botFileAt(dir, path string) (BotFile, bool) {
	st, err := os.Stat(path)
	if err != nil || !st.Mode().IsRegular() {
		return BotFile{}, false
	}
	rel, err := filepath.Rel(dir, path)
	if err != nil {
		return BotFile{}, false
	}
	rel = filepath.ToSlash(rel)
	f := BotFile{RelPath: rel, Path: path, Name: rel, Kind: BotFileOther, Size: st.Size()}
	if name, ok := strings.CutPrefix(rel, botNotesDir+"/"); ok && !strings.Contains(name, "/") && strings.HasSuffix(name, ".md") {
		f.Kind, f.Name = BotFileNote, strings.TrimSuffix(name, ".md")
	} else if rel == botMemoryFile {
		f.Kind = BotFileMemory
	}
	if st.Size() > 0 && st.Size() <= botFilePreviewBytes {
		if raw, err := os.ReadFile(path); err == nil && bytes.IndexByte(raw[:min(len(raw), 512)], 0) < 0 {
			f.FirstLine = firstLineOf(string(raw))
		}
	}
	return f, true
}

// firstLineOf is the first line with words in it, without its heading marks.
func firstLineOf(text string) string {
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(noteHeading.ReplaceAllString(strings.TrimSpace(line), ""))
		if line == "" {
			continue
		}
		if utf8.RuneCountInString(line) > firstLineChars {
			return string([]rune(line)[:firstLineChars])
		}
		return line
	}
	return ""
}

var errOutsideBotFolder = errors.New("Use a relative path inside the bot’s folder.")

// CreateBotFile makes a new file in a bot's folder. A plain name (with or
// without .md) becomes a note, which the bot sees listed in its instructions; a
// path or another extension is made as given.
func CreateBotFile(dataDir, botID, name string) (BotFile, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return BotFile{}, errors.New("Give the file a name.")
	}
	dir := botDir(dataDir, botID)
	rel, content := filepath.FromSlash(name), ""
	if plain := strings.TrimSuffix(name, ".md"); !strings.ContainsAny(plain, `/\.`) {
		file, err := botNoteFile(plain)
		if err != nil {
			return BotFile{}, err
		}
		rel, content = filepath.Join(botNotesDir, file), "# "+plain+"\n\n"
	}
	path, err := inBotFolder(dir, rel)
	if err != nil {
		return BotFile{}, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return BotFile{}, err
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if errors.Is(err, fs.ErrExist) {
		return BotFile{}, fmt.Errorf("%q already exists.", filepath.ToSlash(rel))
	}
	if err != nil {
		return BotFile{}, err
	}
	_, err = f.WriteString(content)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return BotFile{}, err
	}
	out, _ := botFileAt(dir, path)
	return out, nil
}

// DeleteBotFile removes a file from a bot's folder. Its memory is cleared by
// editing it instead.
func DeleteBotFile(dataDir, botID, relPath string) error {
	path, err := inBotFolder(botDir(dataDir, botID), filepath.FromSlash(relPath))
	if err != nil {
		return err
	}
	if path == BotMemoryPath(dataDir, botID) {
		return errors.New("Edit Memory to clear MEMORY.md.")
	}
	if st, err := os.Stat(path); err != nil || !st.Mode().IsRegular() {
		return errors.New("That file no longer exists.")
	}
	return os.Remove(path)
}

// inBotFolder resolves a path the user gave, refusing one that would leave the
// folder or name something hidden in it.
func inBotFolder(dir, rel string) (string, error) {
	if !filepath.IsLocal(rel) {
		return "", errOutsideBotFolder
	}
	for _, part := range strings.Split(filepath.Clean(rel), string(filepath.Separator)) {
		if strings.HasPrefix(part, ".") {
			return "", errOutsideBotFolder
		}
	}
	return filepath.Join(dir, rel), nil
}
