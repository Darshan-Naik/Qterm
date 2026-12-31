package main

import (
	"fmt"
	"slices"

	"qterm/internal/agentcli"
	"qterm/internal/fsx"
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

// MemoryRead returns one agent’s memory file and its version.
func (a *App) MemoryRead(adapterID string) (fsx.TextRead, error) {
	return memory.Read(memoryFile(adapterID))
}

// MemoryWrite saves one agent’s memory file over the version it was made from.
func (a *App) MemoryWrite(adapterID, content, expected string) fsx.WriteResult {
	return memory.Write(memoryFile(adapterID), content, expected)
}

// BotMemoryRead returns a bot’s MEMORY.md and its version.
func (a *App) BotMemoryRead(botID string) (fsx.TextRead, error) {
	if a.store == nil {
		return fsx.TextRead{}, nil
	}
	return memory.ReadBotVersion(a.store.DataDir(), botID)
}

// BotMemoryWrite saves a bot’s MEMORY.md over the version it was made from.
func (a *App) BotMemoryWrite(botID, content, expected string) fsx.WriteResult {
	if a.store == nil {
		return fsx.WriteResult{Error: "App is not ready."}
	}
	return memory.WriteBotChecked(a.store.DataDir(), botID, content, expected)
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
