package main

import (
	"os"

	"qterm/internal/memory"
)

// MemoryOverview lists standing agent memory files.
func (a *App) MemoryOverview() []memory.AgentFile {
	home, _ := os.UserHomeDir()
	return memory.Overview(home, nil)
}

// MemoryRead returns one agent’s memory file contents.
func (a *App) MemoryRead(adapterID string) (string, error) {
	home, _ := os.UserHomeDir()
	return memory.Read(home, adapterID)
}

// MemoryWrite saves one agent’s memory file.
func (a *App) MemoryWrite(adapterID, content string) memory.Result {
	home, _ := os.UserHomeDir()
	return memory.Write(home, adapterID, content)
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
