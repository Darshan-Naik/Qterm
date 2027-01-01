//go:build !engine

package main

import (
	"slices"
	"strings"

	"qterm/internal/appwin"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// The bots shortcut opens a keyboard-driven list of bots from any app, or the
// chat of the only one there is. Pressing it again steps back: from a bot's
// chat to the list, from the list (or a lone bot's chat) to nothing.

const (
	botPickerWidth  = 300
	botPickerHeight = 380
)

// botPickerOrder puts the bots waiting on the user first; the rest keep the
// order the app lists them in.
func botPickerOrder(bots []BotOverlaySnapshot) {
	rank := func(b BotOverlaySnapshot) int {
		if b.NeedsYou {
			return 0
		}
		return 1
	}
	slices.SortStableFunc(bots, func(a, b BotOverlaySnapshot) int { return rank(a) - rank(b) })
}

// ListBotPicker returns every bot's face and status for the picker, those
// waiting on the user first.
func (a *App) ListBotPicker() []BotOverlaySnapshot {
	out := []BotOverlaySnapshot{}
	if a == nil || a.store == nil {
		return out
	}
	for i, b := range a.ListBots() {
		out = append(out, a.snapshotBot(b, i))
	}
	botPickerOrder(out)
	return out
}

// botsHotkeyStep is what the shortcut shows next: the list, one bot's chat, or
// neither, which closes what is up. chatUp is the bot whose chat has the
// keyboard, listUp whether the list has it.
func botsHotkeyStep(botIDs []string, listUp bool, chatUp string) (list bool, chat string) {
	switch {
	case listUp:
		return false, ""
	case len(botIDs) == 1:
		if chatUp != "" {
			return false, ""
		}
		return false, botIDs[0]
	}
	return true, ""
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
	inFront := func(w application.Window, ok bool) bool {
		return ok && w != nil && w.IsVisible() && w.IsFocused()
	}
	listUp := inFront(a.botPickerWindow())
	ids, chatUp := []string{}, ""
	for _, b := range a.ListBots() {
		ids = append(ids, b.ID)
		if chatUp == "" && inFront(a.windows.Get(appwin.BotChat(b.ID))) {
			chatUp = b.ID
		}
	}
	list, chat := botsHotkeyStep(ids, listUp, chatUp)
	if listUp {
		a.HideBotPicker()
	}
	if chatUp != "" {
		a.HideBotOverlayChat(chatUp)
	}
	if list {
		_ = a.ShowBotPicker()
	} else if chat != "" {
		_ = a.OpenBotOverlayChat(chat)
	}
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

// BackToBotPicker goes from a bot's chat to the list of them all.
func (a *App) BackToBotPicker(botID string) error {
	a.HideBotOverlayChat(botID)
	return a.ShowBotPicker()
}

// NewBotFromPicker goes on to the app's window, where bots are made.
func (a *App) NewBotFromPicker() {
	a.HideBotPicker()
	a.sendMenuCommand("new-bot")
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
