package main

import (
	"fmt"
	"slices"

	"qterm/internal/agentcli"
	"qterm/internal/memory"
)

func memoryFile(adapterID string) string {
	ad, ok := agentcli.Find(adapterID)
	if !ok {
		return ""
	}
	return agentcli.MemoryFile(ad)
}

// MemoryOverview lists the standing memory files of the agents in use, and
// any other agent's that has been written.
func (a *App) MemoryOverview() []memory.AgentFile {
	var ids []string
	inUse := map[string]bool{}
	for _, ad := range agentcli.AgentAdapters() {
		ids = append(ids, ad.ID())
		_, available := ad.Available()
		inUse[ad.ID()] = available && !a.isProviderDisabled(ad.ID())
	}
	return slices.DeleteFunc(memory.Overview(ids, memoryFile), func(f memory.AgentFile) bool {
		return !f.Exists && !inUse[f.AdapterID]
	})
}

// MemoryRead returns one agent’s memory file contents.
func (a *App) MemoryRead(adapterID string) (string, error) {
	return memory.Read(memoryFile(adapterID))
}

// MemoryWrite saves one agent’s memory file.
func (a *App) MemoryWrite(adapterID, content string) memory.Result {
	return memory.Write(memoryFile(adapterID), content)
}

// BotMemoryRead returns a bot’s MEMORY.md.
func (a *App) BotMemoryRead(botID string) (string, error) {
	if a.store == nil {
		return "", nil
	}
	return memory.ReadBot(a.store.DataDir(), botID)
}

// BotMemoryWrite saves a bot’s MEMORY.md.
func (a *App) BotMemoryWrite(botID, content string) memory.Result {
	if a.store == nil {
		return memory.Result{OK: false, Error: "App is not ready."}
	}
	return memory.WriteBot(a.store.DataDir(), botID, content)
}

// BotFiles lists every file in a bot's own folder.
func (a *App) BotFiles(botID string) memory.BotFolder {
	if _, ok := a.botByID(botID); !ok {
		return memory.BotFolder{Files: []memory.BotFile{}}
	}
	return memory.ListBotFiles(a.store.DataDir(), botID)
}

// CreateBotFile makes a new file in a bot's folder: a note, for a plain name.
func (a *App) CreateBotFile(botID, name string) (memory.BotFile, error) {
	if _, ok := a.botByID(botID); !ok {
		return memory.BotFile{}, fmt.Errorf("bot not found")
	}
	return memory.CreateBotFile(a.store.DataDir(), botID, name)
}

// DeleteBotFile removes a file from a bot's folder.
func (a *App) DeleteBotFile(botID, relPath string) error {
	if _, ok := a.botByID(botID); !ok {
		return fmt.Errorf("bot not found")
	}
	return memory.DeleteBotFile(a.store.DataDir(), botID, relPath)
}
