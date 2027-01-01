//go:build engine

package main

import (
	"errors"

	"qterm/internal/browser"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/relaunch"
)

// The engine with no screen of its own. This is all it ever asks of one (see
// app_shell.go): a new thing it needs goes here and in the native files both,
// so this list is the whole of the line between them.

// nativeShell is empty but for whether the engine was started.
type nativeShell struct{ on bool }

func (a *App) running() bool { return a != nil && a.on }

var errNoScreen = errors.New("That needs the Qterm app, on the Mac it runs on.")

// What it has to say goes to whoever is connected, which emit sees to.
func (a *App) showInWindows(string, ...any) {}

// emitToMain: whoever is connected is its window.
func (a *App) emitToMain(name string, data any) bool {
	if !a.watched() {
		return false
	}
	a.emit(name, data)
	return true
}

// Asking, picking and opening: a page does these itself (engine/native.ts).
func (a *App) askSystem(_ systemAsk, answer func(bool))                  { answer(false) }
func (a *App) pickFiles(string) ([]string, error)                        { return nil, errNoScreen }
func (a *App) openFileDialog(string, []fileDialogFilter) (string, error) { return "", errNoScreen }
func (a *App) openDirectoryDialog(string) (string, error)                { return "", errNoScreen }
func (a *App) openURL(string) error                                      { return errNoScreen }
func (a *App) copyText(string) bool                                      { return false }
func (a *App) clipboardText() (string, bool)                             { return "", false }

// Starting and ending.
func (a *App) startDesktop()             {}
func (a *App) initNotch()                {}
func (a *App) initSystemHotkeys()        {}
func (a *App) stopNotch()                {}
func (a *App) destroyTray()              {}
func (a *App) quitApp()                  {}
func (a *App) screenInUse() bool         { return false }
func (a *App) mainWindowAs() relaunch.As { return relaunch.Hidden }

// Somebody connected is somebody looking, but what there is to say goes to them
// and is theirs to show.
func (a *App) onScreen() bool   { return a.watched() }
func (a *App) appIsFront() bool { return false }

// Windows, menus and what floats over other apps.
func (a *App) ShowNamedWindow(string) bool                { return false }
func (a *App) closeSecondaryWindows()                     {}
func (a *App) revealWindow()                              {}
func (a *App) bringForward()                              {}
func (a *App) onFocusChange()                             {}
func (a *App) rebuildAppMenu()                            {}
func (a *App) refreshTrayMenu()                           {}
func (a *App) scheduleTrayRefresh()                       {}
func (a *App) screenSettings() []control.Setting          { return nil }
func (a *App) workInFront() bool                          { return false }
func (a *App) ShowBotBubble(string) error                 { return nil }
func (a *App) SyncBotOverlays() error                     { return nil }
func (a *App) HideAllBotOverlays()                        {}
func (a *App) hideOverlaysForBot(string)                  {}
func (a *App) wakeBotBubble(string)                       {}
func (a *App) wakeBotBubbleForSession(string)             {}
func (a *App) botChatVisible(string) bool                 { return false }
func (a *App) botNoteSide(int, int) string                { return "left" }
func (a *App) bubblePlace(config.BotMeta, int) (x, y int) { return 0, 0 }

func (c *appextCallbacks) OpenExtensionWindow(string, string, map[string]any) error {
	return errNoScreen
}
func (c *appextCallbacks) CloseExtensionWindow(string, string) error { return nil }
func (c *appextCallbacks) CloseExtensionWindows(string)              {}

// The built-in browser, which is made of the Mac's own web views.
func (a *App) BrowserOpen(string, string, bool) (browser.Tab, error) {
	return browser.Tab{}, errNoScreen
}
func (a *App) BrowserNavigate(string, string) (browser.Tab, error)      { return browser.Tab{}, errNoScreen }
func (a *App) BrowserSetDevice(string, string) (*browser.Device, error) { return nil, errNoScreen }
func (a *App) BrowserClose(string) error                                { return nil }
func (a *App) closeBrowserTabsRemovedWithLayout(config.SplitNode)       {}
