package main

import (
	"runtime"

	"qterm/internal/appmode"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func (a *App) sendMenuCommand(command string) {
	a.revealWindow()
	a.emit("app:menu-command", command)
}

func (a *App) sendZoomCommand(direction string) {
	a.emit("app:zoom", direction)
}

// mainWindowKeyBindings registers alternate native accelerators that are handled
// at the NSWindow performKeyEquivalent: layer before xterm or embedded webviews
// see the keypress (such as Cmd+Shift+= for Zoom In alongside the menu's Cmd+=).
func (a *App) mainWindowKeyBindings() map[string]func(window application.Window) {
	return map[string]func(window application.Window){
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

	// First submenu is the macOS application menu. Built explicitly so About,
	// Updates, Settings, and Quit stay grouped with native accelerators.
	appMenu := menu.AddSubmenu(appmode.AppTitle)
	appMenu.Add("About " + appmode.AppTitle).OnClick(func(_ *application.Context) {
		a.revealWindow()
		a.emit("app:open-about")
	})
	appMenu.AddSeparator()
	appMenu.Add("Check for Updates…").OnClick(func(_ *application.Context) {
		a.revealWindow()
		a.emit("app:check-updates")
	})
	appMenu.AddSeparator()
	appMenu.Add("Settings…").SetAccelerator("CmdOrCtrl+,").OnClick(func(_ *application.Context) {
		a.revealWindow()
		a.emit("app:open-settings", "appearance")
	})
	appMenu.Add("Usage…").OnClick(func(_ *application.Context) {
		a.revealWindow()
		a.emit("app:open-usage")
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

	fileMenu := menu.AddSubmenu("File")
	fileMenu.Add("New Project…").SetAccelerator("CmdOrCtrl+Shift+n").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("add-project")
	})
	fileMenu.AddSeparator()
	fileMenu.Add("Session History…").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("session-history")
	})
	fileMenu.Add("New Automation…").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("new-automation")
	})
	fileMenu.Add("New Bot…").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("new-bot")
	})

	menu.AddRole(application.EditMenu)

	view := menu.AddSubmenu("View")
	view.Add("Command Palette…").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("command-palette")
	})
	view.Add("Quick Entry").OnClick(func(_ *application.Context) {
		a.toggleQuickEntry()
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
	view.Add("Reset Zoom").SetAccelerator("CmdOrCtrl+0").OnClick(func(_ *application.Context) {
		a.sendZoomCommand("reset")
	})
	view.AddSeparator()
	themeMenu := view.AddSubmenu("Theme")
	themeMenu.Add("System").OnClick(func(_ *application.Context) {
		a.emit("app:theme", "system")
	})
	themeMenu.Add("Dark").OnClick(func(_ *application.Context) {
		a.emit("app:theme", "dark")
	})
	themeMenu.Add("Modern Dark").OnClick(func(_ *application.Context) {
		a.emit("app:theme", "modern-dark")
	})
	themeMenu.Add("Light").OnClick(func(_ *application.Context) {
		a.emit("app:theme", "light")
	})
	view.AddSeparator()
	view.Add("Toggle Zen Mode").SetAccelerator("CmdOrCtrl+Option+z").OnClick(func(_ *application.Context) {
		a.emit("app:toggle-zen")
	})
	if runtime.GOOS == "darwin" && a.app != nil {
		view.AddRole(application.ToggleFullscreen)
	}

	win := menu.AddSubmenu("Window")
	win.Add("Minimize").SetAccelerator("CmdOrCtrl+m").OnClick(func(_ *application.Context) {
		if w, ok := a.mainWindow(); ok {
			w.Minimise()
		}
	})
	win.Add("Zoom").OnClick(func(_ *application.Context) {
		if w, ok := a.mainWindow(); ok {
			w.ToggleMaximise()
		}
	})
	win.AddSeparator()
	win.Add("Reload Window").OnClick(func(_ *application.Context) {
		if w, ok := a.mainWindow(); ok {
			w.Reload()
		}
	})

	// Developer tools only when the inspector is compiled in (wails3 dev / debug).
	if appmode.IsDev {
		dev := menu.AddSubmenu("Developer")
		dev.Add("Toggle Developer Tools").SetAccelerator("CmdOrCtrl+Option+i").OnClick(func(_ *application.Context) {
			a.emit("app:open-inspector")
		})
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
