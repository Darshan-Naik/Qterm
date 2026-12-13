package main

import (
	"runtime"
	"strings"

	"qterm/internal/appmode"

	"github.com/wailsapp/wails/v3/pkg/application"
)

type appThemeChoice struct {
	id    string
	label string
}

var appThemeChoices = []appThemeChoice{
	{id: "system", label: "System"},
	{id: "dark", label: "Dark"},
	{id: "modern-dark", label: "Modern Dark"},
	{id: "light", label: "Light"},
}

func normalizeThemeID(theme string) string {
	t := strings.TrimSpace(theme)
	for _, choice := range appThemeChoices {
		if choice.id == t {
			return t
		}
	}
	return "system"
}

func (a *App) sendMenuCommand(command string) {
	a.revealWindow()
	a.emit("app:menu-command", command)
}

func (a *App) sendZoomCommand(direction string) {
	a.emit("app:zoom", direction)
}

func (a *App) syncMenuTheme(theme string) {
	if a == nil {
		return
	}
	theme = normalizeThemeID(theme)
	a.themeMenuMu.Lock()
	if len(a.themeMenuItems) == 0 {
		a.themeMenuMu.Unlock()
		return
	}
	items := make(map[string]*application.MenuItem, len(a.themeMenuItems))
	for id, item := range a.themeMenuItems {
		items[id] = item
	}
	a.themeMenuMu.Unlock()
	apply := func() {
		for id, item := range items {
			if item != nil {
				item.SetChecked(id == theme)
			}
		}
	}
	if a.app != nil {
		application.InvokeAsync(apply)
		return
	}
	apply()
}

// mainWindowKeyBindings registers alternate native accelerators that are handled
// at the NSWindow performKeyEquivalent: layer before xterm or embedded webviews
// see the keypress (such as Cmd+F so macOS WKWebView does not swallow it, and
// Cmd+Shift+= for Zoom In alongside the menu's Cmd+=).
func (a *App) mainWindowKeyBindings() map[string]func(window application.Window) {
	return map[string]func(window application.Window){
		"CmdOrCtrl+f": func(_ application.Window) {
			a.emit("app:find", "main")
		},
		"CmdOrCtrl+Shift+=": func(_ application.Window) {
			a.sendZoomCommand("in")
		},
		"CmdOrCtrl+Plus": func(_ application.Window) {
			a.sendZoomCommand("in")
		},
	}
}

func (a *App) buildAppMenu() *application.Menu {
	menu := application.NewMenu()

	appMenu := menu.AddSubmenu(appmode.AppTitle)
	appMenu.Add("About " + appmode.AppTitle).OnClick(func(_ *application.Context) {
		a.revealWindow()
		a.emit("app:open-about")
	})
	appMenu.Add("Check for Updates").OnClick(func(_ *application.Context) {
		a.revealWindow()
		a.emit("app:check-updates")
	})
	appMenu.AddSeparator()
	appMenu.Add("Settings").SetAccelerator("CmdOrCtrl+,").OnClick(func(_ *application.Context) {
		a.revealWindow()
		a.emit("app:open-settings", "appearance")
	})
	appMenu.AddSeparator()
	// No accelerators on these: their shortcuts are rebindable in the renderer,
	// and a native menu accelerator would pin the key and swallow it first.
	appMenu.Add("Add Project").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("add-project")
	})
	appMenu.Add("Session History").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("session-history")
	})
	appMenu.Add("New Automation").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("new-automation")
	})
	appMenu.Add("New Bot").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("new-bot")
	})
	if runtime.GOOS == "darwin" && a.app != nil {
		appMenu.AddSeparator()
		appMenu.AddRole(application.Hide)
		appMenu.AddRole(application.HideOthers)
		appMenu.AddRole(application.UnHide)
	}
	appMenu.AddSeparator()
	appMenu.Add("Quit " + appmode.AppTitle).SetAccelerator("CmdOrCtrl+q").OnClick(func(_ *application.Context) {
		if a.app != nil {
			a.app.Quit()
		}
	})

	menu.AddRole(application.EditMenu)

	view := menu.AddSubmenu("View")
	view.Add("Reload").SetAccelerator("CmdOrCtrl+r").OnClick(func(_ *application.Context) {
		if w, ok := a.mainWindow(); ok {
			w.Reload()
		}
	})
	// Leave Force Reload without an accelerator so Cmd+Shift+R stays bound to Rename Session.
	view.Add("Force Reload").OnClick(func(_ *application.Context) {
		if w, ok := a.mainWindow(); ok {
			w.ForceReload()
		}
	})
	view.Add("Toggle Inspector").SetAccelerator("CmdOrCtrl+Option+i").OnClick(func(_ *application.Context) {
		a.ToggleDevTools()
	})
	view.AddSeparator()
	// Route zoom through the renderer store instead of native WKWebView zoom roles
	// so persisted UI zoom and Settings > Appearance always stay in sync.
	view.Add("Zoom In").SetAccelerator("CmdOrCtrl+=").OnClick(func(_ *application.Context) {
		a.sendZoomCommand("in")
	})
	view.Add("Zoom Out").SetAccelerator("CmdOrCtrl+-").OnClick(func(_ *application.Context) {
		a.sendZoomCommand("out")
	})
	view.Add("Actual Size").SetAccelerator("CmdOrCtrl+0").OnClick(func(_ *application.Context) {
		a.sendZoomCommand("reset")
	})
	view.AddSeparator()
	view.Add("Usage").OnClick(func(_ *application.Context) {
		a.revealWindow()
		a.emit("app:open-usage")
	})
	themeMenu := view.AddSubmenu("Theme")
	activeTheme := normalizeThemeID(a.GetConfig().Theme)
	themeItems := make(map[string]*application.MenuItem, len(appThemeChoices))
	for _, choice := range appThemeChoices {
		id := choice.id
		item := themeMenu.AddRadio(choice.label, id == activeTheme)
		item.OnClick(func(_ *application.Context) {
			_ = a.SaveTheme(id)
			a.emit("app:theme", id)
		})
		themeItems[id] = item
	}
	a.themeMenuMu.Lock()
	a.themeMenuItems = themeItems
	a.themeMenuMu.Unlock()
	view.AddSeparator()
	view.Add("Toggle Zen Mode").SetAccelerator("CmdOrCtrl+Option+z").OnClick(func(_ *application.Context) {
		a.emit("app:toggle-zen")
	})
	if runtime.GOOS == "darwin" && a.app != nil {
		view.AddRole(application.ToggleFullscreen)
	}

	return menu
}

func (a *App) setupMenu() {
	if a.app == nil || a.menuSetup {
		return
	}
	a.menuSetup = true
	a.app.Menu.Set(a.buildAppMenu())
	a.initTray()
}
