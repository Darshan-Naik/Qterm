package main

import (
	"strings"

	"qterm/internal/appwin"

	"github.com/wailsapp/wails/v3/pkg/application"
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
	appwin.ShowOverlay(w)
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
	return a.windows.EnsureOverlay(appwin.Overlay{
		Name:        appwin.BotPicker,
		Title:       "Bots",
		URL:         "/?window=bot-picker",
		Width:       botPickerWidth,
		Height:      botPickerHeight,
		Dismissable: true,
		OnClose:     a.HideBotPicker,
	}, nil)
}
