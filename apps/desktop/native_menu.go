//go:build !engine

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
	a.withMenuKey(appMenu.Add("Settings"), "openSettings", "CmdOrCtrl+,").OnClick(func(_ *application.Context) {
		a.revealWindow()
		a.emit("app:open-settings", "appearance")
	})
	appMenu.AddSeparator()
	// No accelerators on these: a native one takes its key before a terminal or
	// a field that wants it, and the renderer knows when to leave it to them.
	appMenu.Add("Add Project").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("add-project")
	})
	appMenu.Add("Session History").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("session-history")
	})
	appMenu.Add("New Schedule").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("new-schedule")
	})
	appMenu.Add("New Bot").OnClick(func(_ *application.Context) {
		a.sendMenuCommand("new-bot")
	})
	if a.appext != nil {
		appMenu.AddSeparator()
		// Here because an extension's stylesheet can hide anything in the
		// window, Settings included, but not this.
		label, pause := "Turn Off All Extensions", !a.appext.Paused()
		if !pause {
			label = "Turn On Extensions"
		}
		appMenu.Add(label).OnClick(func(_ *application.Context) {
			go a.SetAppExtensionsPaused(pause)
		})
	}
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
	a.withMenuKey(view.Add("Zoom In"), "zoomIn", "CmdOrCtrl+=").OnClick(func(_ *application.Context) {
		a.sendZoomCommand("in")
	})
	a.withMenuKey(view.Add("Zoom Out"), "zoomOut", "CmdOrCtrl+-").OnClick(func(_ *application.Context) {
		a.sendZoomCommand("out")
	})
	a.withMenuKey(view.Add("Actual Size"), "zoomReset", "CmdOrCtrl+0").OnClick(func(_ *application.Context) {
		a.sendZoomCommand("reset")
	})
	view.AddSeparator()
	view.Add("Usage").OnClick(func(_ *application.Context) {
		a.revealWindow()
		a.emit("app:open-usage")
	})
	a.fillThemeMenu(view.AddSubmenu("Theme"))
	if label := a.doodleMenuLabel(); label != "" {
		view.Add(label).OnClick(func(_ *application.Context) {
			a.emit("app:toggle-doodle")
		})
	}
	view.AddSeparator()
	a.withMenuKey(view.Add("Toggle Zen Mode"), "toggleZenMode", "CmdOrCtrl+Option+z").OnClick(func(_ *application.Context) {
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

// rebuildAppMenu draws the menu again after something it shows changed.
func (a *App) rebuildAppMenu() {
	if a.app == nil || !a.menuSetup {
		return
	}
	application.InvokeAsync(func() { a.app.Menu.Set(a.buildAppMenu()) })
}
