package main

import (
	"fmt"
	"runtime"
	"sync"

	"qterm/internal/keepawake"

	"github.com/wailsapp/wails/v3/pkg/application"
)

type appTray struct {
	mu   sync.Mutex
	tray *application.SystemTray
}

func (a *App) initTray() {
	if a == nil || a.app == nil {
		return
	}
	tray := a.app.SystemTray.New()
	if tray == nil {
		return
	}
	tray.SetTooltip("Qterm")
	if runtime.GOOS == "darwin" && len(appIcon) > 0 {
		tray.SetIcon(appIcon)
	} else if len(appIcon) > 0 {
		tray.SetIcon(appIcon)
	}
	a.tray = &appTray{tray: tray}
	a.refreshTrayMenu()
}

func (a *App) refreshTrayMenu() {
	if a == nil || a.app == nil || a.tray == nil || a.tray.tray == nil {
		return
	}
	a.tray.mu.Lock()
	defer a.tray.mu.Unlock()

	menu := a.app.NewMenu()
	menu.Add("Show Qterm").OnClick(func(_ *application.Context) {
		a.revealWindow()
	})
	menu.Add("Quick Entry").OnClick(func(_ *application.Context) {
		a.toggleQuickEntry()
	})
	menu.AddSeparator()

	waiting := 0
	a.waitingMu.Lock()
	waiting = len(a.waiting)
	a.waitingMu.Unlock()
	if waiting > 0 {
		label := fmt.Sprintf("%d waiting on you", waiting)
		if waiting == 1 {
			label = "1 waiting on you"
		}
		menu.Add(label).OnClick(func(_ *application.Context) {
			a.revealWindow()
			a.emit("app:jump-unread")
		})
		menu.AddSeparator()
	}

	awake := keepawake.Active()
	awakeLabel := "Keep awake"
	if awake {
		awakeLabel = "Allow sleep"
	}
	menu.Add(awakeLabel).OnClick(func(_ *application.Context) {
		_ = keepawake.Set(!awake)
		a.refreshTrayMenu()
	})
	menu.AddSeparator()
	menu.Add("Quit Qterm").OnClick(func(_ *application.Context) {
		a.app.Quit()
	})
	a.tray.tray.SetMenu(menu)
}

// RefreshTrayMenu rebuilds the tray menu (exposed for the frontend after activity changes).
func (a *App) RefreshTrayMenu() {
	a.refreshTrayMenu()
}
