package memory

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// AgentFile describes the standing memory file one agent CLI reads.
type AgentFile struct {
	AdapterID string `json:"adapterId"`
	Path      string `json:"path"`
	Exists    bool   `json:"exists"`
}

// Result is a save outcome.
type Result struct {
	OK    bool   `json:"ok"`
	Error string `json:"error,omitempty"`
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

// Read returns a memory file's contents (empty string if missing).
func Read(path string) (string, error) {
	if path == "" {
		return "", errNoFile
	}
	data, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return "", nil
	}
	return string(data), err
}

// Write saves a memory file, creating parent dirs as needed.
func Write(path, content string) Result {
	if path == "" {
		return Result{OK: false, Error: errNoFile.Error()}
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return Result{OK: false, Error: err.Error()}
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		return Result{OK: false, Error: err.Error()}
	}
	return Result{OK: true}
}

var errNoFile = errors.New("That agent keeps no memory file.")

const botMemoryFile = "MEMORY.md"

func botDir(dataDir, botID string) string {
	return filepath.Join(dataDir, "bots", botID)
}

// BotDir is a bot's own folder (its MEMORY.md and notes live here).
func BotDir(dataDir, botID string) string { return botDir(dataDir, botID) }

// BotMemoryPath is the path of a bot's MEMORY.md.
func BotMemoryPath(dataDir, botID string) string {
	return filepath.Join(botDir(dataDir, botID), botMemoryFile)
}

// ReadBot returns a bot’s MEMORY.md (empty if missing).
func ReadBot(dataDir, botID string) (string, error) {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return "", fmt.Errorf("Need a bot id.")
	}
	data, err := os.ReadFile(filepath.Join(botDir(dataDir, botID), botMemoryFile))
	if err != nil {
		if os.IsNotExist(err) {
			return "", nil
		}
		return "", err
	}
	return string(data), nil
}

// WriteBot saves a bot’s MEMORY.md.
func WriteBot(dataDir, botID, content string) Result {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return Result{OK: false, Error: "Need a bot id."}
	}
	dir := botDir(dataDir, botID)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return Result{OK: false, Error: err.Error()}
	}
	text := strings.TrimSpace(content)
	if text != "" {
		text += "\n"
	}
	if err := os.WriteFile(filepath.Join(dir, botMemoryFile), []byte(text), 0o644); err != nil {
		return Result{OK: false, Error: err.Error()}
	}
	return Result{OK: true}
}

const (
	botNotesDir      = "notes"
	maxBotNoteChars  = 100_000
	maxBotNotesCount = 50
)

var (
	noteSlugUnsafe = regexp.MustCompile(`[^a-z0-9]+`)
	noteHeading    = regexp.MustCompile(`^#+\s*`)
)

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
			for _, line := range strings.Split(string(raw), "\n") {
				cleaned := strings.TrimSpace(noteHeading.ReplaceAllString(strings.TrimSpace(line), ""))
				if cleaned != "" {
					if len(cleaned) > 120 {
						cleaned = cleaned[:120]
					}
					firstLine = cleaned
					break
				}
			}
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
	firstLine := ""
	for _, line := range strings.Split(text, "\n") {
		cleaned := strings.TrimSpace(noteHeading.ReplaceAllString(strings.TrimSpace(line), ""))
		if cleaned != "" {
			if len(cleaned) > 120 {
				cleaned = cleaned[:120]
			}
			firstLine = cleaned
			break
		}
	}
	return BotNote{Name: slug, Path: p, FirstLine: firstLine}, nil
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
