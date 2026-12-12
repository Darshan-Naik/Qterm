package memory

import (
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

// Paths for adapters that keep a user-editable memory file. Keys match
// agentcli ids. Paths use the user’s home; missing adapters are omitted.
func agentPaths(home string) map[string]string {
	if home == "" {
		return nil
	}
	return map[string]string{
		"claude": filepath.Join(home, ".claude", "CLAUDE.md"),
		"codex":  filepath.Join(home, ".codex", "AGENTS.md"),
		"gemini": filepath.Join(home, ".gemini", "GEMINI.md"),
		"agy":    filepath.Join(home, ".gemini", "GEMINI.md"),
		"grok":   filepath.Join(home, ".grok", "AGENTS.md"),
		"cursor": filepath.Join(home, ".cursor", "AGENTS.md"),
	}
}

// Overview lists memory files for the given adapter ids (empty = all known).
func Overview(home string, adapterIDs []string) []AgentFile {
	paths := agentPaths(home)
	if len(adapterIDs) == 0 {
		adapterIDs = make([]string, 0, len(paths))
		for id := range paths {
			adapterIDs = append(adapterIDs, id)
		}
		// Stable-ish order for UI.
		order := []string{"claude", "codex", "gemini", "agy", "grok", "cursor"}
		adapterIDs = order
	}
	out := make([]AgentFile, 0, len(adapterIDs))
	seen := map[string]struct{}{}
	for _, id := range adapterIDs {
		p, ok := paths[id]
		if !ok {
			continue
		}
		if _, dup := seen[id]; dup {
			continue
		}
		seen[id] = struct{}{}
		_, err := os.Stat(p)
		out = append(out, AgentFile{AdapterID: id, Path: p, Exists: err == nil})
	}
	return out
}

func pathOf(home, adapterID string) (string, bool) {
	p, ok := agentPaths(home)[adapterID]
	return p, ok
}

// Read returns the agent memory file contents (empty string if missing).
func Read(home, adapterID string) (string, error) {
	path, ok := pathOf(home, adapterID)
	if !ok {
		return "", fmt.Errorf("That agent keeps no memory file.")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return "", nil
		}
		return "", err
	}
	return string(data), nil
}

// Write saves agent memory, creating parent dirs as needed.
func Write(home, adapterID, content string) Result {
	path, ok := pathOf(home, adapterID)
	if !ok {
		return Result{OK: false, Error: "That agent keeps no memory file."}
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return Result{OK: false, Error: err.Error()}
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		return Result{OK: false, Error: err.Error()}
	}
	return Result{OK: true}
}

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
