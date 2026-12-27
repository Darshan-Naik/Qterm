package main

import (
	"fmt"
	"sort"
	"strings"

	"qterm/internal/appwin"
	"qterm/internal/config"
)

const maxQuitConfirmNames = 5

// workingSessionNames names the sessions quitting would cut off: an agent
// mid-turn or stopped on a question. One at its prompt, a shell, and whatever
// else runs in a terminal carry on or start again, and aren't asked about.
func (a *App) workingSessionNames() []string {
	if a == nil {
		return nil
	}
	var names []string
	for _, s := range a.activity.Snapshot() {
		if !s.Busy() {
			continue
		}
		name := strings.TrimSpace(a.sessionDisplayName(s.SessionID))
		if name == "" {
			name = "Session"
		}
		names = append(names, name)
	}
	sort.Strings(names)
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

// confirmRestart asks the same question before restarting into an update, and
// waits for the answer. Asked before anything is started: a no leaves the
// update ready and untouched.
func (a *App) confirmRestart() bool {
	working := a.workingSessionNames()
	if len(working) == 0 || !a.confirmQuitEnabled() {
		return true
	}
	a.quitMu.Lock()
	if a.quitPromptOpen {
		a.quitMu.Unlock()
		return false
	}
	a.quitPromptOpen = true
	prompter := a.quitPrompter
	a.quitMu.Unlock()
	if prompter == nil {
		prompter = a.showQuitConfirmDialog
	}
	answer := make(chan bool, 1)
	prompter(working, func(yes bool) { answer <- yes })
	yes := <-answer
	a.quitMu.Lock()
	a.quitPromptOpen = false
	a.quitMu.Unlock()
	return yes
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
