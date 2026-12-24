package main

import (
	"encoding/json"
	"time"

	"qterm/internal/relaunch"
)

// Coming back as it was after a restart into an update: the open tabs, the
// browser's pages, and how the window stood.

const (
	eventRestarting = "app:restarting"
	// tabsWait is how long the window gets to say what is open in it.
	tabsWait = 1500 * time.Millisecond
)

// mainWindowAs is how the window stands now, to come back the same way and not
// in the user's face.
func (a *App) mainWindowAs() relaunch.As {
	w, ok := a.mainWindow()
	if !ok {
		return relaunch.Hidden
	}
	a.windowMu.Lock()
	hidden := a.windowHidden
	a.windowMu.Unlock()
	switch {
	case w.IsMinimised():
		return relaunch.Minimized
	case hidden || !w.IsVisible():
		return relaunch.Hidden
	case a.appIsFront():
		return relaunch.Front
	}
	return relaunch.Behind
}

func (a *App) leaveRelaunchNote(as relaunch.As) {
	if a.store == nil {
		return
	}
	note := relaunch.Note{At: time.Now(), Window: as, Tabs: a.askForTabs()}
	if a.browser != nil {
		for _, t := range a.browser.List(nil) {
			if t.InApp && t.URL != "" {
				note.Pages = append(note.Pages, relaunch.Page{ProjectID: t.ProjectID, URL: t.URL, Focused: t.Focused})
			}
		}
	}
	if err := relaunch.Leave(a.store.DataDir(), note); err != nil {
		println("relaunch note:", err.Error())
	}
}

func (a *App) discardRelaunchNote() {
	if a.store != nil {
		relaunch.Discard(a.store.DataDir())
	}
}

// askForTabs has the main window hand over what is open in it. A window that
// doesn't answer just starts on its last session.
func (a *App) askForTabs() json.RawMessage {
	if a.app == nil {
		return nil
	}
	answer := make(chan json.RawMessage, 1)
	a.relaunchMu.Lock()
	a.relaunchTabs = answer
	a.relaunchMu.Unlock()
	a.emit(eventRestarting)
	select {
	case tabs := <-answer:
		return tabs
	case <-time.After(tabsWait):
		return nil
	}
}

// KeepTabsForRestart is the main window's answer to app:restarting.
func (a *App) KeepTabsForRestart(tabsJSON string) {
	a.relaunchMu.Lock()
	answer := a.relaunchTabs
	a.relaunchTabs = nil
	a.relaunchMu.Unlock()
	if answer != nil && json.Valid([]byte(tabsJSON)) {
		answer <- json.RawMessage(tabsJSON)
	}
}

// TabsAfterRestart is what was open before the restart that installed an
// update, once, with the browser's pages opened again. "" on any other launch.
func (a *App) TabsAfterRestart() string {
	a.relaunchMu.Lock()
	note := a.relaunched
	a.relaunched = relaunch.Note{}
	a.relaunchMu.Unlock()
	if a.browser != nil && a.browser.HasSurface() {
		for _, p := range note.Pages {
			_, _ = a.browser.Open(p.ProjectID, p.URL, p.Focused)
		}
		if len(note.Pages) > 0 {
			a.emit("browser:changed", nil)
		}
	}
	return string(note.Tabs)
}
