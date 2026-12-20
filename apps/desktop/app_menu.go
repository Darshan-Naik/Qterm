package main

import (
	"runtime"
	"slices"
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

// MenuThemeChoice is an extension theme as View > Theme lists it. Its key is
// "<extensionId>:<themeId>", so it never collides with a built-in theme.
type MenuThemeChoice struct {
	Key   string `json:"key"`
	Label string `json:"label"`
}

// menuThemeCurrentLocked is the entry View > Theme marks: the extension theme
// in force, else the built-in one. Callers hold themeMenuMu.
func (a *App) menuThemeCurrentLocked() string {
	if a.menuExtTheme != "" {
		for _, t := range a.menuExtThemes {
			if t.Key == a.menuExtTheme {
				return t.Key
			}
		}
	}
	return normalizeThemeID(a.menuThemeMode)
}

// markMenuTheme moves the radio mark to the current entry. Built-in and
// extension themes sit in two radio groups, so every item is set explicitly.
func (a *App) markMenuTheme() {
	a.themeMenuMu.Lock()
	if len(a.themeMenuItems) == 0 {
		a.themeMenuMu.Unlock()
		return
	}
	current := a.menuThemeCurrentLocked()
	items := make(map[string]*application.MenuItem, len(a.themeMenuItems))
	for id, item := range a.themeMenuItems {
		items[id] = item
	}
	a.themeMenuMu.Unlock()
	apply := func() {
		for id, item := range items {
			if item != nil {
				item.SetChecked(id == current)
			}
		}
	}
	if a.app != nil {
		application.InvokeAsync(apply)
		return
	}
	apply()
}

func (a *App) syncMenuTheme(theme string) {
	if a == nil {
		return
	}
	a.themeMenuMu.Lock()
	a.menuThemeMode = normalizeThemeID(theme)
	a.themeMenuMu.Unlock()
	a.markMenuTheme()
}

// SyncMenuThemes is the frontend reporting which extension themes are on and
// which theme is in force, so View > Theme lists and marks the same ones the
// app does. current is a built-in theme id or an extension theme's key.
func (a *App) SyncMenuThemes(current string, extensions []MenuThemeChoice) {
	if a == nil {
		return
	}
	list := make([]MenuThemeChoice, 0, len(extensions))
	for _, t := range extensions {
		key := strings.TrimSpace(t.Key)
		label := strings.TrimSpace(t.Label)
		if key == "" || label == "" {
			continue
		}
		if len(label) > 80 {
			label = label[:80]
		}
		list = append(list, MenuThemeChoice{Key: key, Label: label})
		if len(list) == 50 {
			break
		}
	}
	current = strings.TrimSpace(current)

	a.themeMenuMu.Lock()
	changed := !slices.Equal(list, a.menuExtThemes)
	a.menuExtThemes = list
	a.menuExtTheme = ""
	if normalizeThemeID(current) == current {
		a.menuThemeMode = current
	} else {
		a.menuExtTheme = current
	}
	themeMenu, root := a.themeMenu, a.appMenu
	a.themeMenuMu.Unlock()

	if !changed || themeMenu == nil || root == nil || a.app == nil {
		a.markMenuTheme()
		return
	}
	application.InvokeAsync(func() {
		themeMenu.Clear()
		a.addThemeItems(themeMenu)
		root.Update()
	})
}

// addThemeItems fills View > Theme: the built-in themes, then those from
// extensions that are on. The app applies a pick and reports back through
// SaveTheme / SyncMenuThemes, which keeps the mark honest.
func (a *App) addThemeItems(themeMenu *application.Menu) {
	mode := normalizeThemeID(a.GetConfig().Theme)
	a.themeMenuMu.Lock()
	if a.menuThemeMode == "" {
		a.menuThemeMode = mode
	}
	current := a.menuThemeCurrentLocked()
	extensions := slices.Clone(a.menuExtThemes)
	a.themeMenuMu.Unlock()

	items := make(map[string]*application.MenuItem, len(appThemeChoices)+len(extensions))
	for _, choice := range appThemeChoices {
		id := choice.id
		item := themeMenu.AddRadio(choice.label, id == current)
		item.OnClick(func(_ *application.Context) {
			_ = a.SaveTheme(id)
			a.emit("app:theme", id)
			a.emit("app:pick-theme", id)
		})
		items[id] = item
	}
	if len(extensions) > 0 {
		themeMenu.AddSeparator()
	}
	for _, choice := range extensions {
		key := choice.Key
		item := themeMenu.AddRadio(choice.Label, key == current)
		item.OnClick(func(_ *application.Context) {
			a.emit("app:pick-theme", key)
		})
		items[key] = item
	}
	a.themeMenuMu.Lock()
	a.themeMenu = themeMenu
	a.themeMenuItems = items
	a.themeMenuMu.Unlock()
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
	a.addThemeItems(view.AddSubmenu("Theme"))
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
	menu := a.buildAppMenu()
	a.themeMenuMu.Lock()
	a.appMenu = menu
	a.themeMenuMu.Unlock()
	a.app.Menu.Set(menu)
	a.initTray()
}
