package memory

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	"qterm/internal/fsx"
	"qterm/internal/mdtext"
)

// AgentFile describes the standing memory file one agent CLI reads.
type AgentFile struct {
	AdapterID string `json:"adapterId"`
	Path      string `json:"path"`
	Exists    bool   `json:"exists"`
}

// Overview looks up the memory file of each agent; paths are by agent id, in
// the order given by ids.
func Overview(ids []string, pathOf func(id string) string) []AgentFile {
	out := make([]AgentFile, 0, len(ids))
	for _, id := range ids {
		path := pathOf(id)
		if path == "" {
			continue
		}
		_, err := os.Stat(path)
		out = append(out, AgentFile{AdapterID: id, Path: path, Exists: err == nil})
	}
	return out
}

// Read returns a memory file's contents (empty if missing).
func Read(path string) (fsx.TextRead, error) {
	if path == "" {
		return fsx.TextRead{}, errNoFile
	}
	return fsx.ReadText(path)
}

// Write saves a memory file over the version it was made from, creating parent
// dirs as needed.
func Write(path, content, expected string) fsx.WriteResult {
	if path == "" {
		return fsx.WriteResult{Error: errNoFile.Error()}
	}
	return fsx.WriteChecked(path, content, expected)
}

var (
	errNoFile = errors.New("That agent keeps no memory file.")
	errNoBot  = errors.New("Need a bot id.")
)

const (
	botMemoryFile = "MEMORY.md"
	botWorkFolder = "work"
)

func botDir(dataDir, botID string) string {
	return filepath.Join(dataDir, "bots", botID)
}

// BotDir is a bot's own folder (its MEMORY.md and notes live here).
func BotDir(dataDir, botID string) string { return botDir(dataDir, botID) }

// BotWorkDir is the folder a bot's workers run in, inside its own.
func BotWorkDir(dataDir, botID string) string {
	return filepath.Join(botDir(dataDir, botID), botWorkFolder)
}

// BotMemoryPath is the path of a bot's MEMORY.md.
func BotMemoryPath(dataDir, botID string) string {
	return filepath.Join(botDir(dataDir, botID), botMemoryFile)
}

// ReadBot returns a bot’s MEMORY.md (empty if missing).
func ReadBot(dataDir, botID string) (string, error) {
	read, err := ReadBotVersion(dataDir, botID)
	return read.Text, err
}

// ReadBotVersion returns a bot’s MEMORY.md and which version of it that is.
func ReadBotVersion(dataDir, botID string) (fsx.TextRead, error) {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return fsx.TextRead{}, errNoBot
	}
	return fsx.ReadText(BotMemoryPath(dataDir, botID))
}

// WriteBot saves a bot’s MEMORY.md whatever is in it now: the bot writing its own.
func WriteBot(dataDir, botID, content string) fsx.WriteResult {
	return writeBot(dataDir, botID, content, fsx.WriteText)
}

// WriteBotChecked saves a bot’s MEMORY.md over the version it was made from.
func WriteBotChecked(dataDir, botID, content, expected string) fsx.WriteResult {
	return writeBot(dataDir, botID, content, func(path, text string) fsx.WriteResult {
		return fsx.WriteChecked(path, text, expected)
	})
}

func writeBot(dataDir, botID, content string, write func(path, text string) fsx.WriteResult) fsx.WriteResult {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return fsx.WriteResult{Error: errNoBot.Error()}
	}
	text := strings.TrimSpace(content)
	if text != "" {
		text += "\n"
	}
	return write(BotMemoryPath(dataDir, botID), text)
}

const (
	botNotesDir      = "notes"
	maxBotNoteChars  = 100_000
	maxBotNotesCount = 50
)

// notePreviewChars is how much of a note's first line is listed with it.
const notePreviewChars = 120

var noteSlugUnsafe = regexp.MustCompile(`[^a-z0-9]+`)

// BotNote describes one named markdown note stored in a bot's notes folder.
type BotNote struct {
	Name      string `json:"name"`
	Path      string `json:"path"`
	FirstLine string `json:"firstLine,omitempty"`
}

func botNoteFile(name string) (string, error) {
	s := strings.ToLower(strings.TrimSpace(name))
	s = strings.TrimSuffix(s, ".md")
	s = noteSlugUnsafe.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	if len(s) > 60 {
		s = strings.TrimRight(s[:60], "-")
	}
	if s == "" {
		return "", fmt.Errorf(`A note needs a name, like "review-style-guide".`)
	}
	return s + ".md", nil
}

// ListBotNotes lists a bot's saved named notes sorted by name.
func ListBotNotes(dataDir, botID string) []BotNote {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return nil
	}
	dir := filepath.Join(botDir(dataDir, botID), botNotesDir)
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	names := make([]string, 0, len(entries))
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".md") {
			continue
		}
		names = append(names, e.Name())
	}
	sort.Strings(names)
	out := make([]BotNote, 0, len(names))
	for _, file := range names {
		p := filepath.Join(dir, file)
		firstLine := ""
		if raw, err := os.ReadFile(p); err == nil {
			firstLine = mdtext.Preview(string(raw), notePreviewChars)
		}
		out = append(out, BotNote{
			Name:      strings.TrimSuffix(file, ".md"),
			Path:      p,
			FirstLine: firstLine,
		})
	}
	return out
}

// ReadBotNote reads one named markdown note for a bot.
func ReadBotNote(dataDir, botID, name string) (string, error) {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return "", fmt.Errorf("Need a bot id.")
	}
	file, err := botNoteFile(name)
	if err != nil {
		return "", err
	}
	p := filepath.Join(botDir(dataDir, botID), botNotesDir, file)
	data, err := os.ReadFile(p)
	if err != nil {
		if os.IsNotExist(err) {
			return "", fmt.Errorf("No note %q.", name)
		}
		return "", err
	}
	return string(data), nil
}

// SaveBotNote creates or replaces a named markdown note in a bot's folder.
func SaveBotNote(dataDir, botID, name, content string) (BotNote, error) {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return BotNote{}, fmt.Errorf("Need a bot id.")
	}
	file, err := botNoteFile(name)
	if err != nil {
		return BotNote{}, err
	}
	text := strings.TrimSpace(content)
	if text == "" {
		return BotNote{}, fmt.Errorf("There is nothing to save.")
	}
	if len(text) > maxBotNoteChars {
		return BotNote{}, fmt.Errorf("That is too long for one note. Split it into several.")
	}
	existing := ListBotNotes(dataDir, botID)
	slug := strings.TrimSuffix(file, ".md")
	exists := false
	for _, n := range existing {
		if n.Name == slug {
			exists = true
			break
		}
	}
	if !exists && len(existing) >= maxBotNotesCount {
		return BotNote{}, fmt.Errorf("You have too many notes already. Delete or merge some before adding another.")
	}
	dir := filepath.Join(botDir(dataDir, botID), botNotesDir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return BotNote{}, err
	}
	p := filepath.Join(dir, file)
	if err := os.WriteFile(p, []byte(text+"\n"), 0o644); err != nil {
		return BotNote{}, err
	}
	return BotNote{Name: slug, Path: p, FirstLine: mdtext.Preview(text, notePreviewChars)}, nil
}

// DeleteBotNote removes a named markdown note from a bot's folder.
func DeleteBotNote(dataDir, botID, name string) error {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return fmt.Errorf("Need a bot id.")
	}
	file, err := botNoteFile(name)
	if err != nil {
		return err
	}
	p := filepath.Join(botDir(dataDir, botID), botNotesDir, file)
	if _, err := os.Stat(p); err != nil {
		if os.IsNotExist(err) {
			return fmt.Errorf("No note %q.", name)
		}
		return err
	}
	return os.Remove(p)
}
