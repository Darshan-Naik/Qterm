package main

import (
	"fmt"
	"sort"
	"strings"

	"qterm/internal/appwin"
	"qterm/internal/config"
)

const maxQuitConfirmNames = 5

// workingSessionNames returns the deduplicated display names of sessions whose
// agents are currently mid-turn or waiting on user input.
func (a *App) workingSessionNames() []string {
	if a == nil {
		return nil
	}
	seen := map[string]struct{}{}
	var names []string
	add := func(sessionID, fallbackName string) {
		sessionID = strings.TrimSpace(sessionID)
		if sessionID != "" {
			if _, ok := seen[sessionID]; ok {
				return
			}
			seen[sessionID] = struct{}{}
		}
		name := strings.TrimSpace(a.sessionDisplayName(sessionID))
		if name == "" {
			name = strings.TrimSpace(fallbackName)
		}
		if name == "" {
			name = "Session"
		}
		names = append(names, name)
	}

	if a.chat != nil {
		ids := a.chat.BusySessionIDs()
		sort.Strings(ids)
		for _, id := range ids {
			add(id, "")
		}
	}
	if a.status != nil {
		ids := a.status.WorkingSessionIDs()
		sort.Strings(ids)
		for _, id := range ids {
			add(id, "")
		}
		awaiting := a.status.AwaitingSessionIDs()
		sort.Strings(awaiting)
		for _, id := range awaiting {
			add(id, "")
		}
	}

	a.waitingMu.Lock()
	waitingIDs := make([]string, 0, len(a.waiting))
	for id := range a.waiting {
		waitingIDs = append(waitingIDs, id)
	}
	a.waitingMu.Unlock()
	sort.Strings(waitingIDs)
	for _, id := range waitingIDs {
		if a.pty != nil {
			if _, ok := a.pty.Get(id); !ok {
				continue
			}
		}
		add(id, "")
	}

	a.activityMu.Lock()
	act := a.activity
	a.activityMu.Unlock()
	for _, row := range act.Input {
		if a.pty != nil && row.SessionID != "" {
			if _, ok := a.pty.Get(row.SessionID); !ok {
				continue
			}
		}
		add(row.SessionID, row.Name)
	}
	for _, row := range act.Running {
		if a.pty != nil && row.SessionID != "" {
			if _, ok := a.pty.Get(row.SessionID); !ok {
				continue
			}
		}
		add(row.SessionID, row.Name)
	}

	return names
}

func (a *App) sessionDisplayName(id string) string {
	if id == "" {
		return ""
	}
	if a.pty != nil {
		if s, ok := a.pty.Get(id); ok && strings.TrimSpace(s.Name) != "" {
			return s.Name
		}
	}
	if meta, ok := a.sessionMeta(id); ok && strings.TrimSpace(meta.Name) != "" {
		return meta.Name
	}
	return ""
}

func (a *App) confirmQuitEnabled() bool {
	if a == nil || a.store == nil {
		return true
	}
	return config.ConfirmQuitWhileWorkingEnabled(a.store.Get())
}

func formatQuitConfirmCopy(working []string) (title, message string) {
	n := len(working)
	if n <= 1 {
		title = "An agent is still working"
	} else {
		title = fmt.Sprintf("%d agents are still working", n)
	}
	shown := working
	suffix := ""
	if len(shown) > maxQuitConfirmNames {
		shown = shown[:maxQuitConfirmNames]
		suffix = ", …"
	}
	pronoun := "them"
	if n <= 1 {
		pronoun = "it"
	}
	message = fmt.Sprintf("%s%s\n\nQuitting stops %s mid-turn.", strings.Join(shown, ", "), suffix, pronoun)
	return title, message
}

// markQuitConfirmed bypasses the confirmation prompt on an already-confirmed
// restart (for example, applying an update).
func (a *App) markQuitConfirmed() {
	if a == nil {
		return
	}
	a.quitMu.Lock()
	a.quitConfirmed = true
	a.quitPromptOpen = false
	a.quitMu.Unlock()
}

// shouldQuit is the Wails ShouldQuit hook (macOS applicationShouldTerminate:).
// When agents are mid-turn or awaiting input and quit confirmation is enabled,
// it cancels the immediate terminate and displays a native confirmation dialog.
func (a *App) shouldQuit() bool {
	if a == nil {
		return true
	}
	a.quitMu.Lock()
	if a.shuttingDown || a.quitConfirmed {
		a.quitConfirmed = true
		a.quitMu.Unlock()
		return true
	}
	if !a.confirmQuitEnabled() {
		a.quitConfirmed = true
		a.quitMu.Unlock()
		return true
	}
	working := a.workingSessionNames()
	if len(working) == 0 {
		a.quitConfirmed = true
		a.quitMu.Unlock()
		return true
	}
	if a.quitPromptOpen {
		a.quitMu.Unlock()
		if a.poster != nil {
			a.poster.BringToFront()
		}
		return false
	}
	a.quitPromptOpen = true
	prompter := a.quitPrompter
	a.quitMu.Unlock()

	onDecision := func(confirmed bool) {
		a.quitMu.Lock()
		a.quitPromptOpen = false
		if confirmed {
			a.quitConfirmed = true
		}
		a.quitMu.Unlock()
		if confirmed && a.app != nil {
			go a.app.Quit()
		}
	}

	if prompter != nil {
		prompter(working, onDecision)
		return false
	}
	a.showQuitConfirmDialog(working, onDecision)
	return false
}

func (a *App) showQuitConfirmDialog(working []string, onDecision func(confirm bool)) {
	if a.app == nil {
		onDecision(true)
		return
	}
	// Make sure the dialog is visible even if the main window was hidden to the tray.
	if a.poster != nil {
		a.poster.BringToFront()
	}
	title, message := formatQuitConfirmCopy(working)
	dlg := a.app.Dialog.Warning().
		SetTitle(title).
		SetMessage(message)
	dlg.AddButton("Cancel").SetAsDefault().SetAsCancel().OnClick(func() {
		onDecision(false)
	})
	dlg.AddButton("Quit").OnClick(func() {
		onDecision(true)
	})
	dlg.Show()
}

// SaveConfirmQuitWhileWorking persists whether quitting confirms while agents are busy.
func (a *App) SaveConfirmQuitWhileWorking(enabled bool) error {
	if a == nil || a.store == nil {
		return nil
	}
	return a.store.Update(func(cfg *config.AppConfig) {
		cfg.ConfirmQuitWhileWorking = boolPtr(enabled)
	})
}

func (a *App) closeSecondaryWindows() {
	if a == nil || a.windows == nil {
		return
	}
	for _, name := range []string{appwin.Prompt, appwin.Review, appwin.Diff, appwin.Browser, appwin.Session} {
		a.windows.Close(name)
	}
	if a.store != nil {
		for _, b := range a.store.Get().Bots {
			if b.ID != "" {
				a.windows.Close(appwin.BotBubble(b.ID))
				a.windows.Close(appwin.BotChat(b.ID))
			}
		}
	}
}
