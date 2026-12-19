package main

import (
	"strings"

	"qterm/internal/appwin"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// The bots shortcut opens a keyboard-driven list of bots from any app.
// Pressing it again steps back: from a bot's chat to the list, from the list
// to nothing.

const (
	botPickerWidth  = 300
	botPickerHeight = 380
)

// ListBotPicker returns every bot's face and status for the picker.
func (a *App) ListBotPicker() []BotOverlaySnapshot {
	out := []BotOverlaySnapshot{}
	if a == nil || a.store == nil {
		return out
	}
	for i, b := range a.ListBots() {
		out = append(out, a.snapshotBot(b, i))
	}
	return out
}

func (a *App) botPickerWindow() (application.Window, bool) {
	if a == nil || a.windows == nil {
		return nil, false
	}
	w, ok := a.windows.Get(appwin.BotPicker)
	return w, ok && w != nil
}

// onBotsHotkey is the system-wide bots shortcut.
func (a *App) onBotsHotkey() {
	if a == nil || a.windows == nil || a.app == nil {
		return
	}
	if w, ok := a.botPickerWindow(); ok && w.IsVisible() && w.IsFocused() {
		a.HideBotPicker()
		return
	}
	for _, b := range a.ListBots() {
		if w, ok := a.windows.Get(appwin.BotChat(b.ID)); ok && w != nil && w.IsVisible() && w.IsFocused() {
			a.HideBotOverlayChat(b.ID)
			break
		}
	}
	_ = a.ShowBotPicker()
}

// ShowBotPicker opens the bot list near the top of the screen under the cursor.
func (a *App) ShowBotPicker() error {
	if a == nil || a.windows == nil || a.app == nil {
		return nil
	}
	w, err := a.ensureBotPickerWindow()
	if err != nil {
		return err
	}
	px, py, ok := cursorScreenPoint()
	if !ok {
		px, py = 0, 0
	}
	area := a.workAreaForPoint(px, py)
	x := area.X + (area.Width-botPickerWidth)/2
	y := area.Y + area.Height/5
	x, y = clampToRect(area, botPickerWidth, botPickerHeight, x, y)
	a.HideBotBubbleMenu()
	w.SetPosition(x, y)
	a.emit("bot-picker:shown")
	w.Show()
	makeOverlayWindowTransparent(w.NativeWindow())
	w.Focus()
	return nil
}

// HideBotPicker closes the bot list.
func (a *App) HideBotPicker() {
	a.HideNamedWindow(appwin.BotPicker)
}

// PickBot opens a bot's chat from the list.
func (a *App) PickBot(botID string) error {
	botID = strings.TrimSpace(botID)
	a.HideBotPicker()
	if botID == "" {
		return nil
	}
	return a.OpenBotOverlayChat(botID)
}

func (a *App) ensureBotPickerWindow() (application.Window, error) {
	if w, ok := a.botPickerWindow(); ok {
		return w, nil
	}
	w, err := a.windows.Ensure(application.WebviewWindowOptions{
		Name:             appwin.BotPicker,
		Title:            "Bots",
		Width:            botPickerWidth,
		Height:           botPickerHeight,
		MinWidth:         botPickerWidth,
		MaxWidth:         botPickerWidth,
		MinHeight:        botPickerHeight,
		MaxHeight:        botPickerHeight,
		Frameless:        true,
		AlwaysOnTop:      true,
		DisableResize:    true,
		HideOnFocusLost:  true,
		HideOnEscape:     true,
		BackgroundType:   application.BackgroundTypeTransparent,
		BackgroundColour: application.NewRGBA(0, 0, 0, 0),
		URL:              "/?window=bot-picker",
		Hidden:           true,
		Mac: application.MacWindow{
			Backdrop:      application.MacBackdropTransparent,
			DisableShadow: true,
			CornerType:    application.MacWindowCornerTypeSquare,
			TitleBar:      application.MacTitleBarHidden,
			Appearance:    application.NSAppearanceNameDarkAqua,
			WindowClass:   application.MacWindowClassPanel,
			PanelPreferences: application.MacPanelPreferences{
				FloatingPanel: true,
				NonActivating: true,
			},
			WindowLevel: application.MacWindowLevelFloating,
			CollectionBehavior: application.MacWindowCollectionBehaviorCanJoinAllSpaces |
				application.MacWindowCollectionBehaviorFullScreenAuxiliary |
				application.MacWindowCollectionBehaviorIgnoresCycle,
		},
		Windows: application.WindowsWindow{
			HiddenOnTaskbar: true,
		},
	})
	if err != nil {
		return nil, err
	}
	makeOverlayWindowTransparent(w.NativeWindow())
	w.OnWindowEvent(events.Common.WindowShow, func(_ *application.WindowEvent) {
		makeOverlayWindowTransparent(w.NativeWindow())
	})
	w.OnWindowEvent(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if e != nil {
			e.Cancel()
		}
		a.HideBotPicker()
	})
	return w, nil
}
