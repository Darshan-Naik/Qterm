//go:build !engine

package main

import (
	"strings"

	"qterm/internal/appwin"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const (
	botNoteWidth  = 260
	botNoteHeight = 64
	// botNoteInset tucks the note into the bubble window's transparent margin.
	botNoteInset = 10
)

// botNoteSide puts the note left of the face unless that runs off its screen.
func (a *App) botNoteSide(bubbleX, bubbleY int) string {
	left := bubbleX - botNoteWidth + botNoteInset
	if a == nil || a.app == nil {
		if left < 0 {
			return "right"
		}
		return "left"
	}
	for _, s := range a.app.Screen.GetAll() {
		if bubbleX >= s.X && bubbleX < s.X+s.Size.Width && bubbleY >= s.Y && bubbleY < s.Y+s.Size.Height {
			if left < s.X {
				return "right"
			}
			return "left"
		}
	}
	if left < 0 {
		return "right"
	}
	return "left"
}

func (a *App) placeBotNote(botID string, bubbleX, bubbleY int) {
	if a == nil || a.windows == nil {
		return
	}
	w, ok := a.windows.Get(appwin.BotNote(botID))
	if !ok || w == nil || !w.IsVisible() {
		return
	}
	x := bubbleX - botNoteWidth + botNoteInset
	if a.botNoteSide(bubbleX, bubbleY) == "right" {
		x = bubbleX + botBubbleSize - botNoteInset
	}
	w.SetPosition(x, bubbleY+(botBubbleSize-botNoteHeight)/2)
}

// ShowBotNote shows the speech note beside a bot's face.
func (a *App) ShowBotNote(botID string) error {
	botID = strings.TrimSpace(botID)
	if a == nil || a.windows == nil || a.app == nil || botID == "" {
		return nil
	}
	if !a.BotBubbleVisible(botID) {
		return nil
	}
	snap, err := a.GetBotOverlay(botID)
	if err != nil || snap.Note == nil {
		a.HideBotNote(botID)
		return err
	}
	w, err := a.ensureBotNoteWindow(botID)
	if err != nil {
		return err
	}
	appwin.ShowOverlay(w)
	a.placeBotNote(botID, snap.BubbleX, snap.BubbleY)
	a.emit("bot-note:shown", botID)
	return nil
}

// HideBotNote hides a bot's speech note when present.
func (a *App) HideBotNote(botID string) {
	if a == nil || a.windows == nil {
		return
	}
	if w, ok := a.windows.Get(appwin.BotNote(botID)); ok && w != nil && w.IsVisible() {
		w.Hide()
	}
}

func (a *App) ensureBotNoteWindow(botID string) (application.Window, error) {
	name := appwin.BotNote(botID)
	if w, ok := a.windows.Get(name); ok && w != nil {
		return w, nil
	}
	return a.windows.EnsureOverlay(appwin.Overlay{
		Name:    name,
		Title:   "Bot note",
		URL:     "/?window=bot-note&bot=" + botID,
		Width:   botNoteWidth,
		Height:  botNoteHeight,
		OnClose: func() { a.HideBotNote(botID) },
	}, nil)
}
