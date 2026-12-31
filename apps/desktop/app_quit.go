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

// quitQuestion is what quitting would cut off, as a question.
func quitQuestion(working []string) AppQuestion {
	title, them := "An agent is still working", "it"
	if n := len(working); n > 1 {
		title, them = fmt.Sprintf("%d agents are still working", n), "them"
	}
	return AppQuestion{
		Title: title, Description: "Quitting stops " + them + " mid-turn.", Items: working,
		ConfirmLabel: "Quit", Destructive: true, Remember: "Don't ask again",
	}
}

// askToStopAgents asks in the app's window, and with the system's dialog when
// no page answers there.
func (a *App) askToStopAgents(working []string, onDecision func(confirm bool)) {
	go func() {
		q := quitQuestion(working)
		answer, asked := a.askInWindow(q)
		if !asked {
			a.showQuitConfirmDialog(q, onDecision)
			return
		}
		if answer.OK && answer.Remember {
			_ = a.SaveConfirmQuitWhileWorking(false)
		}
		onDecision(answer.OK)
	}()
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
// When agents are mid-turn or awaiting input and quit confirmation is enabled, or
// a file holds unsaved text, it cancels the immediate terminate and asks: about
// the agents first, then about the files.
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
	var working []string
	if a.confirmQuitEnabled() {
		working = a.workingSessionNames()
	}
	if len(working) == 0 && !a.hasUnsavedFiles() {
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

	finish := func(confirmed bool) {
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
	onDecision := func(confirmed bool) {
		if !confirmed || !a.hasUnsavedFiles() {
			finish(confirmed)
			return
		}
		go func() { finish(a.settleUnsaved()) }()
	}

	if len(working) == 0 {
		onDecision(true)
		return false
	}
	if prompter != nil {
		prompter(working, onDecision)
		return false
	}
	a.askToStopAgents(working, onDecision)
	return false
}

// confirmRestart asks the same question before restarting into an update, and
// waits for the answer. Asked before anything is started: a no leaves the
// update ready and untouched.
func (a *App) confirmRestart() bool {
	working := a.workingSessionNames()
	if len(working) == 0 || !a.confirmQuitEnabled() {
		return a.settleUnsaved()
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
		prompter = a.askToStopAgents
	}
	answer := make(chan bool, 1)
	prompter(working, func(yes bool) { answer <- yes })
	yes := <-answer
	a.quitMu.Lock()
	a.quitPromptOpen = false
	a.quitMu.Unlock()
	return yes && a.settleUnsaved()
}

func (a *App) showQuitConfirmDialog(q AppQuestion, onDecision func(confirm bool)) {
	if a.app == nil {
		onDecision(true)
		return
	}
	// Make sure the dialog is visible even if the main window was hidden to the tray.
	if a.poster != nil {
		a.poster.BringToFront()
	}
	shown, suffix := q.Items, ""
	if len(shown) > maxQuitConfirmNames {
		shown, suffix = shown[:maxQuitConfirmNames], ", …"
	}
	dlg := a.app.Dialog.Warning().
		SetTitle(q.Title).
		SetMessage(strings.Join(shown, ", ") + suffix + "\n\n" + q.Description)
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
	return a.updateSetting(func(cfg *config.AppConfig) {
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
