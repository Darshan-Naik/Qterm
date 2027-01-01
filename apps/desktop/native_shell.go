//go:build !engine

package main

import (
	"context"
	"qterm/internal/appmode"
	"qterm/internal/appwin"
	"qterm/internal/browser"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/notch/panel"
	"qterm/internal/relaunch"
	"qterm/internal/sysidle"
	"qterm/internal/sysperm"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// macChromeTitleBar configures a transparent, full-size-content macOS titlebar
// with the compact unified toolbar style (40pt height, traffic lights centered
// at y=20pt to match --titlebar-height: 40px and ending at x=72pt).
var macChromeTitleBar = application.MacTitleBar{
	AppearsTransparent:   true,
	Hide:                 false,
	HideTitle:            true,
	FullSizeContent:      true,
	UseToolbar:           true,
	HideToolbarSeparator: true,
	ToolbarStyle:         application.MacToolbarStyleUnifiedCompact,
}

// nativeShell is the part of the app that is this computer's own screen. All of
// it goes through Wails, and nothing outside the files built with it
// (!engine) may: the engine is the rest, and runs as well without
// (native_none.go).
type nativeShell struct {
	app       *application.App
	windows   *appwin.Registry
	tray      *appTray
	notchDesk *panel.Desk
	trayLater trayTimer

	opening             windowOpening
	windowMu            sync.Mutex
	windowHidden        bool
	hideAfterFullscreen bool
	browserLogs         logNews
	botDragMu           sync.Mutex
	botDrag             *botBubbleDrag
	botResize           *botChatResize
	botMenuMu           sync.Mutex
	botMenuBotID        string
	botFrontMu          sync.Mutex
	botFrontTimer       *time.Timer
	botScreensTimer     *time.Timer
	appInFront          bool
	hotkeysTaken        hotkeyTaken
	menuSetup           bool
	browserHist         *browser.History
	browserExt          *browser.ExtensionManager
	browserPerms        *browser.Permissions
}

// running reports whether there is anybody to tell: tests build an App that
// was never started.
func (a *App) running() bool { return a != nil && a.app != nil }

// showInWindows raises an event in the app's own windows.
func (a *App) showInWindows(name string, data ...any) { a.app.Event.Emit(name, data...) }

// openURL opens a link in the system's browser.
func (a *App) openURL(url string) error { return a.app.Browser.OpenURL(url) }

// copyText puts text on the clipboard, and clipboardText reads it.
func (a *App) copyText(text string) bool { return a.app.Clipboard.SetText(text) }

func (a *App) clipboardText() (string, bool) { return a.app.Clipboard.Text() }

// attach wires the Wails v3 application and named-window registry.
func (a *App) attach(app *application.App) {
	if a == nil || app == nil {
		return
	}
	a.app = app
	a.windows = appwin.New(app)
}

// ServiceName keeps frontend bindings under the familiar "App" service.
func (a *App) ServiceName() string { return "App" }

// ServiceStartup runs after the Wails application is ready.
func (a *App) ServiceStartup(_ context.Context, _ application.ServiceOptions) error {
	a.startup()
	return nil
}

// ServiceShutdown is a no-op; cleanup runs from application OnShutdown so it
// still executes if service shutdown ordering changes.
func (a *App) ServiceShutdown() error { return nil }

// emitToMain sends an event to the main window alone, for what only it can do
// or answer. False when there is no window to send it to.
func (a *App) emitToMain(name string, data any) bool {
	w, ok := a.mainWindow()
	if !ok || w == nil {
		return false
	}
	w.DispatchWailsEvent(&application.CustomEvent{Name: name, Data: data})
	return true
}

// bindWindowFullscreenEvents pushes fullscreen transitions for a window to the
// frontend so titlebar chrome collapses or restores --traffic-inset live.
func (a *App) bindWindowFullscreenEvents(w application.Window) {
	if a == nil || w == nil {
		return
	}
	name := w.Name()
	emit := func(fullscreen bool) {
		a.emit("window:fullscreen", map[string]any{
			"window":     name,
			"fullscreen": fullscreen,
		})
	}
	w.OnWindowEvent(events.Mac.WindowWillEnterFullScreen, func(_ *application.WindowEvent) {
		emit(true)
	})
	w.OnWindowEvent(events.Mac.WindowDidEnterFullScreen, func(_ *application.WindowEvent) {
		emit(true)
	})
	w.OnWindowEvent(events.Mac.WindowWillExitFullScreen, func(_ *application.WindowEvent) {
		emit(false)
	})
	w.OnWindowEvent(events.Mac.WindowDidExitFullScreen, func(_ *application.WindowEvent) {
		emit(false)
	})
	w.OnWindowEvent(events.Common.WindowFullscreen, func(_ *application.WindowEvent) {
		emit(true)
	})
	w.OnWindowEvent(events.Common.WindowUnFullscreen, func(_ *application.WindowEvent) {
		emit(false)
	})
	w.OnWindowEvent(events.Common.WindowRuntimeReady, func(_ *application.WindowEvent) {
		emit(w.IsFullscreen())
	})
}

func (a *App) mainWindow() (application.Window, bool) {
	if a == nil || a.windows == nil {
		return nil, false
	}
	return a.windows.Main()
}

// ShowNamedWindow shows and focuses a previously created named window.
func (a *App) ShowNamedWindow(name string) bool {
	if a == nil || a.windows == nil {
		return false
	}
	return a.windows.Show(name)
}

// HideNamedWindow hides a named window when it exists.
func (a *App) HideNamedWindow(name string) bool {
	if a == nil || a.windows == nil {
		return false
	}
	return a.windows.Hide(name)
}

// HasNamedWindow reports whether a named window is currently registered.
func (a *App) HasNamedWindow(name string) bool {
	if a == nil || a.windows == nil {
		return false
	}
	_, ok := a.windows.Get(name)
	return ok
}

func (a *App) openDirectoryDialog(title string) (string, error) {
	if a == nil || a.app == nil {
		return "", nil
	}
	dialog := a.app.Dialog.OpenFile()
	if title != "" {
		dialog.SetTitle(title)
	}
	return dialog.
		CanChooseFiles(false).
		CanChooseDirectories(true).
		PromptForSingleSelection()
}

func (a *App) openFileDialog(title string, filters []fileDialogFilter) (string, error) {
	if a == nil || a.app == nil {
		return "", nil
	}
	dialog := a.app.Dialog.OpenFile()
	if title != "" {
		dialog.SetTitle(title)
	}
	dialog.CanChooseDirectories(false).CanChooseFiles(true)
	for _, f := range filters {
		dialog.AddFilter(f.DisplayName, f.Pattern)
	}
	return dialog.PromptForSingleSelection()
}

// startDesktop starts what is the screen's: the built-in browser, the menus, the
// notch, and the permissions macOS asks for in the app's name.
func (a *App) startDesktop() {
	a.startBrowser()
	sysperm.ConfigureTCC(a.store.DataDir(), appmode.AppVersion)
	go sysperm.ClearStaleTCC(func() bool {
		if a.dictation == nil {
			return false
		}
		st := a.dictation.Status()
		if !st.Supported {
			return false
		}
		return st.Speech == "granted"
	})
	a.openDoor()
	// Menu.Update no-ops while app.running is false, and Menu.Set then panics
	// on a nil macosMenu. ServiceStartup runs before that flag flips, so wire
	// the menu on ApplicationStarted (after the native loop is live).
	a.app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(_ *application.ApplicationEvent) {
		application.InvokeAsync(a.setupMenu)
		a.startNotch()
		a.followScreens()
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

func (a *App) hideMainWindow() {
	w, ok := a.mainWindow()
	if !ok {
		return
	}
	a.windowMu.Lock()
	a.windowHidden = true
	if w.IsFullscreen() {
		// Leaving fullscreen before hiding avoids leaving an empty black Space on macOS.
		a.hideAfterFullscreen = true
		a.windowMu.Unlock()
		w.UnFullscreen()
		a.refreshBadge()
		return
	}
	a.hideAfterFullscreen = false
	a.windowMu.Unlock()
	w.Hide()
	a.refreshBadge()
}

func (a *App) onMainWindowExitedFullscreen() {
	a.windowMu.Lock()
	shouldHide := a.hideAfterFullscreen && !a.shuttingDown
	a.hideAfterFullscreen = false
	a.windowMu.Unlock()
	if !shouldHide {
		return
	}
	if w, ok := a.mainWindow(); ok {
		w.Hide()
	}
	a.refreshBadge()
}

func (a *App) revealWindow() {
	w, ok := a.mainWindow()
	if !ok {
		return
	}
	a.windowMu.Lock()
	a.windowHidden = false
	a.hideAfterFullscreen = false
	a.windowMu.Unlock()
	if a.poster != nil {
		a.poster.BringToFront()
	}
	w.Show()
	w.UnMinimise()
	w.Focus()
	a.refreshBadge()
}

func (a *App) toggleWindow() {
	w, ok := a.mainWindow()
	if !ok {
		return
	}
	if a.poster != nil && !a.poster.AppActive() {
		a.revealWindow()
		return
	}
	a.windowMu.Lock()
	hidden := a.windowHidden
	a.windowMu.Unlock()
	if hidden || w.IsMinimised() {
		a.revealWindow()
		return
	}
	a.windowMu.Lock()
	a.windowHidden = true
	a.windowMu.Unlock()
	w.Hide()
	a.refreshBadge()
}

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

// BrowserPickUnpackedExtensionFolder opens a native folder picker for loading an unpacked extension.
func (a *App) BrowserPickUnpackedExtensionFolder() (string, error) {
	if !a.running() {
		return "", errBrowserNotReady()
	}
	dialog := a.app.Dialog.OpenFile()
	if win, ok := a.mainWindow(); ok {
		dialog.AttachToWindow(win)
	}
	path, err := dialog.
		SetTitle("Load unpacked extension").
		SetButtonText("Select").
		CanChooseDirectories(true).
		CanChooseFiles(false).
		PromptForSingleSelection()
	if err != nil {
		return "", nil
	}
	return path, nil
}

// askSystem asks in the system's own dialog.
func (a *App) askSystem(q systemAsk, answer func(yes bool)) {
	dlg := a.app.Dialog.Question()
	if q.warning {
		dlg = a.app.Dialog.Warning()
	}
	dlg.SetTitle(q.title).SetMessage(q.message)
	no := func() *application.Button { return dlg.AddButton(q.no).SetAsCancel().OnClick(func() { answer(false) }) }
	yes := func() *application.Button { return dlg.AddButton(q.yes).OnClick(func() { answer(true) }) }
	other := func() {
		if q.other != "" {
			dlg.AddButton(q.other).OnClick(q.onOther)
		}
	}
	if q.yesIsDefault {
		yes().SetAsDefault()
		other()
		no()
	} else {
		no().SetAsDefault()
		other()
		yes()
	}
	dlg.Show()
}

// pickFiles asks for files in the system's picker. None when it is cancelled.
func (a *App) pickFiles(title string) ([]string, error) {
	dialog := a.app.Dialog.OpenFile()
	dialog.SetTitle(title)
	dialog.CanChooseDirectories(false).CanChooseFiles(true)
	return dialog.PromptForMultipleSelection()
}

// quitApp ends the app.
func (a *App) quitApp() { a.app.Quit() }

// bringForward shows the main window in front.
func (a *App) bringForward() { application.InvokeAsync(a.revealWindow) }

// screenInUse reports whether a restart would close a window that isn't opened
// again, or pull the user back to the app from something else.
func (a *App) screenInUse() bool {
	if !a.running() {
		return false
	}
	for _, w := range a.app.Window.GetAll() {
		if reopensNever(w.Name()) && w.IsVisible() {
			return true
		}
	}
	// Going full screen again takes the user to the app's Space. With the app
	// behind something else, that waits until nobody is at the machine.
	if w, ok := a.mainWindow(); ok && w.IsFullscreen() && !a.appIsFront() {
		idle, known := sysidle.Idle()
		return !known || idle < sysidle.Away
	}
	return false
}

// screenSettings are the settings of what shows outside the app's own page.
func (a *App) screenSettings() []control.Setting {
	cfg := a.store.Get
	return []control.Setting{
		switchSetting("menuBarIcon", "Show agent activity in the menu bar", "Agent activity in the macOS menu bar.",
			func() bool { return config.MenuBarIconEnabled(cfg()) }, a.SaveMenuBarIcon),
		choiceSetting("notchMode", "Notch", "What the MacBook notch shows.",
			[]string{config.NotchAlways, config.NotchNotifications, config.NotchOff},
			map[string]string{config.NotchAlways: "Always", config.NotchNotifications: "Notifications", config.NotchOff: "Off"},
			a.notchMode, a.SaveNotchMode),
		switchSetting("botBubbles", "Show bot bubbles", "Bots floating over other apps.", a.botBubblesOn, a.SaveBotBubbles),
		switchSetting("openLinksInApp", "Open links in the built-in browser", "Links in chat and terminals open here; off, in the system's browser.",
			a.GetOpenLinksInApp, a.SetOpenLinksInApp),
	}
}

// bubblePlace is where a bot's face stands on the screens there are.
func (a *App) bubblePlace(b config.BotMeta, index int) (x, y int) {
	return placeBubble(b, index, a.screens())
}

func (a *App) appIsFront() bool {
	if a.poster == nil {
		return false
	}
	a.windowMu.Lock()
	hidden := a.windowHidden
	a.windowMu.Unlock()
	return a.poster.AppActive() && !hidden
}

func (a *App) markMainVisible() {
	a.windowMu.Lock()
	a.windowHidden = false
	a.hideAfterFullscreen = false
	a.windowMu.Unlock()
	a.refreshBadge()
}

func (a *App) markMainHidden() {
	a.windowMu.Lock()
	a.windowHidden = true
	a.windowMu.Unlock()
	a.refreshBadge()
}

// onScreen reports whether the user can see the app.
func (a *App) onScreen() bool {
	a.windowMu.Lock()
	defer a.windowMu.Unlock()
	return !a.windowHidden
}
