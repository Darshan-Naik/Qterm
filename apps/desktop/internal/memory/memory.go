package memory

import (
	"fmt"
	"os"
	"path/filepath"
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
