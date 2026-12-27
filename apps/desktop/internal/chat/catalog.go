package chat

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const catalogWriteDebounce = 300 * time.Millisecond

// ModelInfo describes one selectable model for an agent adapter.
type ModelInfo struct {
	ID          string   `json:"id"`
	Label       string   `json:"label"`
	Description string   `json:"description,omitempty"`
	Efforts     []string `json:"efforts,omitempty"`
	// DefaultEffort is what it runs at with none chosen, once that is known.
	DefaultEffort string `json:"defaultEffort,omitempty"`
	// Speeds are faster ways it can answer; none where there is only the one.
	Speeds []ModelSpeed `json:"speeds,omitempty"`
	// Ultracode: it can run in ultracode (see Boosts).
	Ultracode bool `json:"ultracode,omitempty"`
	// NoAuto: it can't run in the auto permission mode, though its agent has one.
	NoAuto bool `json:"noAuto,omitempty"`
}

// CommandInfo describes one slash command offered by an agent adapter.
type CommandInfo struct {
	Name         string `json:"name"`
	Description  string `json:"description,omitempty"`
	ArgumentHint string `json:"argumentHint,omitempty"`
}

type catalogDisk struct {
	Models   map[string][]ModelInfo   `json:"models,omitempty"`
	Commands map[string][]CommandInfo `json:"commands,omitempty"`
}

// Catalog persists discovered models per adapter and slash commands per (adapter, cwd)
// so new chats show real provider models immediately and refresh them once a live
// connection reports its current catalog.
type Catalog struct {
	mu       sync.Mutex
	path     string
	models   map[string][]ModelInfo
	commands map[string][]CommandInfo
	timer    *time.Timer
	dirty    bool
	// efforts are default efforts reported for a model not listed yet: an
	// agent can say what it runs at before it lists its models. By adapter and
	// model.
	efforts map[[2]string]string
}

// NewCatalog loads any saved chat catalog from dataDir (safe if absent or unreadable).
func NewCatalog(dataDir string) *Catalog {
	c := &Catalog{
		models:   make(map[string][]ModelInfo),
		commands: make(map[string][]CommandInfo),
		efforts:  make(map[[2]string]string),
	}
	if strings.TrimSpace(dataDir) != "" {
		c.path = filepath.Join(dataDir, "chat-catalog.json")
		c.load()
	}
	return c
}

func (c *Catalog) load() {
	raw, err := os.ReadFile(c.path)
	if err != nil || len(raw) == 0 {
		return
	}
	var disk catalogDisk
	if err := json.Unmarshal(raw, &disk); err != nil {
		return
	}
	if disk.Models != nil {
		c.models = disk.Models
	}
	if disk.Commands != nil {
		c.commands = disk.Commands
	}
}

// KnownModels returns the saved live model list for an adapter, falling back to
// its curated provider defaults until a live connection reports its exact catalog.
func (c *Catalog) KnownModels(adapterID string) []ModelInfo {
	id := normalizeAdapterKey(adapterID)
	c.mu.Lock()
	defer c.mu.Unlock()
	if list := c.models[id]; len(list) > 0 {
		return cloneModels(list)
	}
	return DefaultModelsForAdapter(id)
}

// HasRun reports whether an agent has listed its models itself. Until it has
// run here, KnownModels is only a likely list.
func (c *Catalog) HasRun(adapterID string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.models[normalizeAdapterKey(adapterID)]) > 0
}

// RememberModels replaces the cached live models for an adapter and schedules
// an atomic save. Most agents list their models without saying what effort each
// defaults to, so what was learnt of that stays. It returns the list as kept.
func (c *Catalog) RememberModels(adapterID string, models []ModelInfo) []ModelInfo {
	id := normalizeAdapterKey(adapterID)
	if id == "" || len(models) == 0 {
		return models
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	learnt := make(map[string]string, len(models))
	for _, m := range c.models[id] {
		learnt[m.ID] = m.DefaultEffort
	}
	kept := cloneModels(models)
	for i, m := range kept {
		early := [2]string{id, m.ID}
		if effort := c.efforts[early]; effort != "" {
			learnt[m.ID] = effort
			delete(c.efforts, early)
		}
		if m.DefaultEffort == "" {
			kept[i].DefaultEffort = learnt[m.ID]
		}
	}
	c.models[id] = kept
	c.scheduleSaveLocked()
	return cloneModels(kept)
}

// RememberDefaultEffort records the effort a model ran at with none chosen. It
// reports whether that is news.
func (c *Catalog) RememberDefaultEffort(adapterID, model, effort string) bool {
	id := normalizeAdapterKey(adapterID)
	if id == "" || model == "" || effort == "" {
		return false
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	for i, m := range c.models[id] {
		if m.ID != model {
			continue
		}
		if m.DefaultEffort == effort {
			return false
		}
		c.models[id][i].DefaultEffort = effort
		c.scheduleSaveLocked()
		return true
	}
	c.efforts[[2]string{id, model}] = effort
	return false
}

// KnownCommands returns remembered slash commands for (adapterID, cwd).
func (c *Catalog) KnownCommands(adapterID, cwd string) []CommandInfo {
	key := commandCacheKey(adapterID, cwd)
	if key == "" {
		return nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	list := c.commands[key]
	if len(list) == 0 {
		return nil
	}
	out := make([]CommandInfo, len(list))
	copy(out, list)
	return out
}

// RememberCommands saves slash commands for (adapterID, cwd).
func (c *Catalog) RememberCommands(adapterID, cwd string, commands []CommandInfo) {
	key := commandCacheKey(adapterID, cwd)
	if key == "" || len(commands) == 0 {
		return
	}
	c.mu.Lock()
	out := make([]CommandInfo, len(commands))
	copy(out, commands)
	c.commands[key] = out
	c.scheduleSaveLocked()
	c.mu.Unlock()
}

// Flush writes pending catalog changes synchronously (called on shutdown).
func (c *Catalog) Flush() {
	c.mu.Lock()
	if c.timer != nil {
		c.timer.Stop()
		c.timer = nil
	}
	dirty := c.dirty
	c.dirty = false
	snap := c.snapshotLocked()
	path := c.path
	c.mu.Unlock()
	if dirty && path != "" {
		_ = writeCatalogAtomic(path, snap)
	}
}

func (c *Catalog) scheduleSaveLocked() {
	if c.path == "" {
		return
	}
	c.dirty = true
	if c.timer != nil {
		c.timer.Reset(catalogWriteDebounce)
		return
	}
	c.timer = time.AfterFunc(catalogWriteDebounce, func() {
		c.Flush()
	})
}

func (c *Catalog) snapshotLocked() catalogDisk {
	models := make(map[string][]ModelInfo, len(c.models))
	for k, v := range c.models {
		models[k] = cloneModels(v)
	}
	commands := make(map[string][]CommandInfo, len(c.commands))
	for k, v := range c.commands {
		cp := make([]CommandInfo, len(v))
		copy(cp, v)
		commands[k] = cp
	}
	return catalogDisk{Models: models, Commands: commands}
}

func writeCatalogAtomic(path string, snap catalogDisk) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(snap, "", "  ")
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func cloneModels(in []ModelInfo) []ModelInfo {
	out := make([]ModelInfo, len(in))
	for i, m := range in {
		if len(m.Efforts) > 0 {
			m.Efforts = append([]string(nil), m.Efforts...)
		}
		if len(m.Speeds) > 0 {
			m.Speeds = append([]ModelSpeed(nil), m.Speeds...)
		}
		out[i] = m
	}
	return out
}

func commandCacheKey(adapterID, cwd string) string {
	id := normalizeAdapterKey(adapterID)
	dir := strings.TrimSpace(cwd)
	if id == "" || dir == "" {
		return ""
	}
	return id + "\x00" + dir
}

func normalizeAdapterKey(adapterID string) string {
	key := strings.ToLower(strings.TrimSpace(adapterID))
	switch {
	case key == "antigravity" || strings.HasPrefix(key, "agy"):
		return "agy"
	case strings.HasPrefix(key, "claude"):
		return "claude"
	case strings.HasPrefix(key, "codex"):
		return "codex"
	case strings.HasPrefix(key, "gemini"):
		return "gemini"
	case strings.HasPrefix(key, "cursor"):
		return "cursor"
	case strings.HasPrefix(key, "grok"):
		return "grok"
	default:
		return key
	}
}

// DefaultModelsForAdapter returns provider-specific models before a live connection
// has reported its dynamic list.
func DefaultModelsForAdapter(adapterID string) []ModelInfo {
	switch normalizeAdapterKey(adapterID) {
	case "claude":
		return []ModelInfo{
			// The CLI's own names for the newest of each family, so they never
			// go out of date.
			{
				ID:          "sonnet",
				Label:       "Sonnet",
				Description: "Fast, capable everyday coding model",
				Efforts:     []string{"low", "medium", "high"},
			},
			{
				ID:          "opus",
				Label:       "Opus",
				Description: "Deepest reasoning for complex architecture and debugging",
				Efforts:     []string{"low", "medium", "high", "max"},
			},
			{
				ID:          "haiku",
				Label:       "Haiku",
				Description: "Lightweight and fastest for quick edits",
			},
		}
	case "codex":
		return []ModelInfo{
			{
				ID:          "gpt-5.4",
				Label:       "GPT-5.4",
				Description: "Flagship reasoning and coding model",
				Efforts:     []string{"low", "medium", "high", "xhigh"},
			},
			{
				ID:          "gpt-5.3-codex",
				Label:       "GPT-5.3 Codex",
				Description: "Specialized agentic coding model",
				Efforts:     []string{"low", "medium", "high", "xhigh"},
			},
			{
				ID:          "gpt-5.4-mini",
				Label:       "GPT-5.4 Mini",
				Description: "Fast, lower-latency coding model",
				Efforts:     []string{"low", "medium", "high"},
			},
		}
	case "gemini":
		return []ModelInfo{
			{
				ID:          "gemini-2.5-pro",
				Label:       "Gemini 2.5 Pro",
				Description: "Deep reasoning with large codebase context",
				Efforts:     []string{"low", "medium", "high"},
			},
			{
				ID:          "gemini-2.5-flash",
				Label:       "Gemini 2.5 Flash",
				Description: "Fast everyday responses and edits",
				Efforts:     []string{"low", "medium", "high"},
			},
		}
	case "cursor":
		return []ModelInfo{
			{
				ID:          "auto",
				Label:       "Auto",
				Description: "Automatically selects the best model per turn",
			},
			{
				ID:          "sonnet-4.6",
				Label:       "Claude Sonnet 4.6",
				Description: "Fast everyday coding model",
			},
			{
				ID:          "opus-4.6",
				Label:       "Claude Opus 4.6",
				Description: "Deep reasoning for complex tasks",
			},
			{
				ID:          "gpt-5.4",
				Label:       "GPT-5.4",
				Description: "Flagship OpenAI coding model",
			},
		}
	case "grok":
		return []ModelInfo{
			{
				ID:          "grok-code-fast-1",
				Label:       "Grok Code Fast 1",
				Description: "Fast agentic coding model",
			},
			{
				ID:          "grok-4",
				Label:       "Grok 4",
				Description: "Flagship reasoning model",
			},
		}
	default:
		// ACP-backed adapters (e.g. agy) populate live models from session/new
		// and cache them in chat-catalog.json automatically.
		return nil
	}
}
