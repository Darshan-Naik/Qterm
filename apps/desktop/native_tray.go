//go:build !engine

package main

import (
	"fmt"
	"runtime"
	"strings"
	"sync"
	"time"

	"qterm/internal/config"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const maxTrayRows = 8

// trayKeepAwakeModes is the menu's Keep Awake choice, in order.
var trayKeepAwakeModes = []struct{ mode, label string }{
	{config.KeepAwakeOff, "Off"},
	{config.KeepAwakeAgents, "While agents work"},
	{config.KeepAwakeAlways, "Always"},
}

type appTray struct {
	mu      sync.Mutex
	tray    *application.SystemTray
	visible bool
	offBots func()
}

func (a *App) initTray() {
	if a == nil || a.app == nil {
		return
	}
	if a.store != nil && !config.MenuBarIconEnabled(a.store.Get()) {
		return
	}
	tray := a.app.SystemTray.New()
	if tray == nil {
		return
	}
	tray.SetTooltip("Qterm")
	if len(appIcon) > 0 {
		tray.SetIcon(appIcon)
	}
	if runtime.GOOS == "darwin" {
		tray.SetIconPosition(application.NSImageLeading)
	}
	offBots := a.app.Event.On("bots:changed", func(*application.CustomEvent) {
		a.scheduleTrayRefresh()
	})
	a.tray = &appTray{tray: tray, visible: true, offBots: offBots}
	a.refreshTrayMenu()
}

// syncTray shows or hides the menu-bar icon to match the persisted setting.
func (a *App) syncTray() {
	if a == nil || a.app == nil {
		return
	}
	wanted := true
	if a.store != nil {
		wanted = config.MenuBarIconEnabled(a.store.Get())
	}
	if wanted {
		if a.tray == nil {
			a.initTray()
			return
		}
		a.tray.mu.Lock()
		t := a.tray.tray
		wasVisible := a.tray.visible
		a.tray.visible = true
		a.tray.mu.Unlock()
		if t != nil && !wasVisible {
			t.Show()
		}
		a.refreshTrayMenu()
		return
	}
	if a.tray == nil {
		return
	}
	a.tray.mu.Lock()
	t := a.tray.tray
	a.tray.visible = false
	a.tray.mu.Unlock()
	if t != nil {
		t.Hide()
	}
}

func traySummary(act AgentActivity) string {
	var parts []string
	if n := len(act.Input); n > 0 {
		parts = append(parts, fmt.Sprintf("%d waiting on you", n))
	}
	if n := len(act.Done); n > 0 {
		parts = append(parts, fmt.Sprintf("%d done", n))
	}
	if n := len(act.Running); n > 0 {
		parts = append(parts, fmt.Sprintf("%d running", n))
	}
	return strings.Join(parts, " · ")
}

func trayBadgeLabel(act AgentActivity) string {
	if n := len(act.Input); n > 0 {
		return fmt.Sprintf(" %d", n)
	}
	return ""
}

func formatTrayRowLabel(row AgentActivityRow) string {
	name := strings.TrimSpace(row.Name)
	if name == "" {
		name = "Session"
	}
	project := strings.TrimSpace(row.Project)
	if project == "" {
		return name
	}
	return name + " · " + project
}

func pluralCount(count int, one, many string) string {
	if count == 1 {
		return fmt.Sprintf("1 %s", one)
	}
	return fmt.Sprintf("%d %s", count, many)
}

func (a *App) buildTrayMenu(act AgentActivity) *application.Menu {
	menu := a.app.NewMenu()

	summary := traySummary(act)
	header := summary
	if header == "" {
		header = "All quiet"
	}
	menu.Add(header).SetEnabled(false)
	menu.AddSeparator()

	addedSection := false
	addSection := func(title string, rows []AgentActivityRow) {
		if len(rows) == 0 {
			return
		}
		if addedSection {
			menu.AddSeparator()
		}
		addedSection = true
		menu.AddSectionHeader(title)
		shown := rows
		if len(shown) > maxTrayRows {
			shown = shown[:maxTrayRows]
		}
		for _, row := range shown {
			sid := row.SessionID
			item := menu.Add(formatTrayRowLabel(row)).OnClick(func(_ *application.Context) {
				a.focusSessionInApp(sid)
			})
			if dot := trayDot(row.Color); dot != nil {
				item.SetBitmap(dot)
			}
		}
		if rem := len(rows) - len(shown); rem > 0 {
			menu.Add(fmt.Sprintf("%d more in Qterm", rem)).OnClick(func(_ *application.Context) {
				a.revealWindow()
			})
		}
	}

	addSection("Needs you", act.Input)
	addSection("Done", act.Done)
	addSection("Running", act.Running)

	if a.store != nil {
		botList := a.ListBots()
		if len(botList) > 0 {
			if addedSection {
				menu.AddSeparator()
			}
			addedSection = true
			menu.AddSectionHeader("Bots")
			for _, b := range botList {
				live, waiting, _ := a.botJobStats(b.ID)
				label := b.Name
				switch {
				case waiting > 0:
					label = fmt.Sprintf("%s · %s waiting on you", b.Name, pluralCount(waiting, "job", "jobs"))
				case live > 0:
					label = fmt.Sprintf("%s · %s running", b.Name, pluralCount(live, "job", "jobs"))
				case strings.TrimSpace(b.Purpose) != "":
					label = fmt.Sprintf("%s · %s", b.Name, strings.TrimSpace(b.Purpose))
				}
				sid := b.SessionID
				item := menu.Add(label).OnClick(func(_ *application.Context) {
					if sid != "" {
						a.focusSessionInApp(sid)
					} else {
						a.revealWindow()
					}
				})
				if dot := trayDot(b.Color); dot != nil {
					item.SetBitmap(dot)
				}
			}
		}
	}

	if addedSection {
		menu.AddSeparator()
	}

	menu.Add("Quick Entry").OnClick(func(_ *application.Context) {
		a.toggleQuickEntry()
	})
	menu.Add("Open Qterm").OnClick(func(_ *application.Context) {
		a.revealWindow()
	})

	awake := menu.AddSubmenu("Keep Awake")
	current := a.keepAwakeMode()
	for _, opt := range trayKeepAwakeModes {
		mode := opt.mode
		awake.AddRadio(opt.label, current == mode).OnClick(func(_ *application.Context) {
			_, _ = a.SetKeepAwakeMode(mode)
		})
	}
	menu.AddSeparator()
	menu.Add("Quit Qterm").OnClick(func(_ *application.Context) {
		a.app.Quit()
	})
	return menu
}

func (a *App) refreshTrayMenu() {
	if a == nil || a.app == nil || a.tray == nil {
		return
	}
	act := a.userActivity()
	summary := traySummary(act)
	tooltip := "Qterm"
	if summary != "" {
		tooltip = "Qterm: " + summary
	}
	badge := trayBadgeLabel(act)
	menu := a.buildTrayMenu(act)

	a.tray.mu.Lock()
	t := a.tray.tray
	visible := a.tray.visible
	a.tray.mu.Unlock()
	if t == nil || !visible {
		return
	}
	t.SetLabel(badge)
	t.SetTooltip(tooltip)
	t.SetMenu(menu)
}

// SaveMenuBarIcon persists whether the menu-bar icon is shown and syncs it immediately.
func (a *App) SaveMenuBarIcon(enabled bool) error {
	if a == nil || a.store == nil {
		return nil
	}
	err := a.updateSetting(func(cfg *config.AppConfig) {
		cfg.MenuBarIcon = boolPtr(enabled)
	})
	a.syncTray()
	return err
}

func (a *App) destroyTray() {
	if a == nil || a.tray == nil {
		return
	}
	a.tray.mu.Lock()
	t := a.tray.tray
	offBots := a.tray.offBots
	a.tray.tray = nil
	a.tray.offBots = nil
	a.tray.visible = false
	a.tray.mu.Unlock()
	if offBots != nil {
		offBots()
	}
	if t != nil {
		t.Destroy()
	}
}

// trayTimer coalesces tray rebuilds.
type trayTimer struct {
	mu    sync.Mutex
	timer *time.Timer
}

func (a *App) scheduleTrayRefresh() {
	if a.tray == nil {
		return
	}
	a.trayLater.mu.Lock()
	defer a.trayLater.mu.Unlock()
	if a.trayLater.timer != nil {
		return
	}
	a.trayLater.timer = time.AfterFunc(trayRefreshDelay, func() {
		a.trayLater.mu.Lock()
		a.trayLater.timer = nil
		a.trayLater.mu.Unlock()
		if !a.shuttingDown {
			a.refreshTrayMenu()
		}
	})
}
