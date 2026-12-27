package main

import (
	"path/filepath"

	"qterm/internal/promptstash"
)

const promptStashChangedEvent = "prompt-stash:changed"

func (a *App) promptStash() *promptstash.Store {
	a.stashOnce.Do(func() { a.stash = promptstash.New(filepath.Join(a.store.DataDir(), "prompt-stash")) })
	return a.stash
}

// ListStashedPrompts is what the user set aside, newest first.
func (a *App) ListStashedPrompts() []promptstash.Prompt {
	return a.promptStash().List()
}

// StashPrompt sets aside what a message box holds.
func (a *App) StashPrompt(draft promptstash.Draft, projectID string) error {
	return a.stashChanged(a.promptStash().Add(draft, projectID))
}

// TakeStashedPrompt hands one back for a message box; null when it is gone.
func (a *App) TakeStashedPrompt(id string) (*promptstash.Draft, error) {
	draft, err := a.promptStash().Take(id)
	return draft, a.stashChanged(err)
}

func (a *App) RemoveStashedPrompt(id string) error {
	return a.stashChanged(a.promptStash().Remove(id))
}

// stashChanged gives every window with a message box the stash as it is now.
func (a *App) stashChanged(err error) error {
	if err == nil {
		a.emit(promptStashChangedEvent, a.ListStashedPrompts())
	}
	return err
}
