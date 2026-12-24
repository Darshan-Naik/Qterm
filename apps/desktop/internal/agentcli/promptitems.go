package agentcli

import (
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli/core"
)

// How long a listing answers for: long enough for one round of typing, short
// enough that a skill added on disk shows up the next time.
const promptItemsTTL = 20 * time.Second

// ListPromptItems lists the skills and MCP servers installed for an agent in a
// folder. An agent that can't be asked has none.
func ListPromptItems(id, projectPath string) PromptItems {
	a, ok := Find(id)
	if !ok {
		return core.PromptItemsFrom(nil)
	}
	l, ok := a.(core.PromptLister)
	if !ok {
		items, _ := ListToolsIn(id, projectPath)
		return core.PromptItemsFrom(items)
	}
	items := append(projectTools(a, projectPath), l.ListForPrompt(projectPath)...)
	if m, ok := core.AsMCPManager(a); ok {
		items = append(items, m.List()...)
	}
	return core.PromptItemsFrom(items)
}

type promptItemsKey struct{ adapter, folder string }

type promptItemsEntry struct {
	done  chan struct{}
	at    time.Time
	items PromptItems
}

// PromptItemsCache keeps recent listings; callers asking for the same one at
// once share it.
type PromptItemsCache struct {
	list func(id, folder string) PromptItems
	now  func() time.Time

	mu      sync.Mutex
	entries map[promptItemsKey]*promptItemsEntry
}

// NewPromptItemsCache returns a cache over list.
func NewPromptItemsCache(list func(id, folder string) PromptItems) *PromptItemsCache {
	return &PromptItemsCache{list: list, now: time.Now, entries: map[promptItemsKey]*promptItemsEntry{}}
}

// Get lists what a prompt to this agent in this folder can name.
func (c *PromptItemsCache) Get(id, folder string) PromptItems {
	key := promptItemsKey{id, strings.TrimSpace(folder)}
	c.mu.Lock()
	entry := c.entries[key]
	if entry != nil {
		select {
		case <-entry.done:
			if c.now().Sub(entry.at) < promptItemsTTL {
				c.mu.Unlock()
				return entry.items
			}
		default:
			c.mu.Unlock()
			<-entry.done
			return entry.items
		}
	}
	entry = &promptItemsEntry{done: make(chan struct{})}
	c.entries[key] = entry
	c.mu.Unlock()

	entry.items = c.list(key.adapter, key.folder)
	entry.at = c.now()
	close(entry.done)
	return entry.items
}

// Bust forgets an agent's listings after its tools changed.
func (c *PromptItemsCache) Bust(id string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	for key := range c.entries {
		if key.adapter == id {
			delete(c.entries, key)
		}
	}
}
