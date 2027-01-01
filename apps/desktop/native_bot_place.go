//go:build !engine

package main

import (
	"maps"
	"time"

	"qterm/internal/appwin"
	"qterm/internal/config"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// Where a bot's face goes. It is remembered per display, always kept inside the
// work area, and worked out again when the displays change: one unplugged would
// otherwise take the face out of reach with it.

// botScreensSettle lets a burst of display changes end, and the list of
// screens catch up with it.
const botScreensSettle = 400 * time.Millisecond

func (a *App) screens() []*application.Screen {
	if a == nil || a.app == nil {
		return nil
	}
	return a.app.Screen.GetAll()
}

func primaryScreen(screens []*application.Screen) *application.Screen {
	for _, s := range screens {
		if s.IsPrimary {
			return s
		}
	}
	if len(screens) > 0 {
		return screens[0]
	}
	return nil
}

func screenAt(screens []*application.Screen, x, y int) *application.Screen {
	for _, s := range screens {
		b := s.Bounds
		if b.Width <= 0 || b.Height <= 0 {
			b = application.Rect{X: s.X, Y: s.Y, Width: s.Size.Width, Height: s.Size.Height}
		}
		if x >= b.X && x < b.X+b.Width && y >= b.Y && y < b.Y+b.Height {
			return s
		}
	}
	return nil
}

func bubbleScreen(screens []*application.Screen, x, y int) *application.Screen {
	return screenAt(screens, x+botBubbleSize/2, y+botBubbleSize/2)
}

// placeBubble is where a bot's face goes on these screens: where the user left
// it on its display, or in the line of unmoved ones down the right edge. With
// its display gone it goes to the main one until that is back.
func placeBubble(b config.BotMeta, index int, screens []*application.Screen) (x, y int) {
	saved := b.BubbleX != nil && b.BubbleY != nil
	if len(screens) == 0 && saved {
		return *b.BubbleX, *b.BubbleY
	}
	var on *application.Screen
	for _, s := range screens {
		if b.BubbleDisplay != "" && s.ID == b.BubbleDisplay {
			on = s
		}
	}
	if b.BubbleDisplay == "" && saved {
		// Saved before displays were: where it stands says which.
		on = bubbleScreen(screens, *b.BubbleX, *b.BubbleY)
		if on != nil {
			return clampToRect(screenWorkArea(on), botBubbleSize, botBubbleSize, *b.BubbleX, *b.BubbleY)
		}
	}
	if on == nil {
		on = primaryScreen(screens)
	}
	area := screenWorkArea(on)
	if on != nil {
		if p, ok := b.BubblePlaces[on.ID]; ok {
			return clampToRect(area, botBubbleSize, botBubbleSize, p.X, p.Y)
		}
	}
	x = area.X + area.Width - botBubbleSize - botScreenEdge
	y = area.Y + (area.Height*4)/10 - botBubbleSize/2 + index*botBubbleSize
	return clampToRect(area, botBubbleSize, botBubbleSize, x, y)
}

// rememberBubble records where the user put a face, and on which display.
func rememberBubble(b *config.BotMeta, x, y int, screens []*application.Screen) {
	b.BubbleX, b.BubbleY = &x, &y
	s := bubbleScreen(screens, x, y)
	if s == nil {
		b.BubbleDisplay = ""
		return
	}
	places := maps.Clone(b.BubblePlaces)
	if places == nil {
		places = map[string]config.BubblePlace{}
	}
	places[s.ID] = config.BubblePlace{X: x, Y: y}
	b.BubbleDisplay, b.BubblePlaces = s.ID, places
}

// followScreens puts the faces back in reach whenever the displays change.
func (a *App) followScreens() {
	a.app.Event.OnApplicationEvent(events.Mac.ApplicationDidChangeScreenParameters, func(*application.ApplicationEvent) {
		a.botFrontMu.Lock()
		defer a.botFrontMu.Unlock()
		if a.botScreensTimer != nil {
			a.botScreensTimer.Stop()
		}
		a.botScreensTimer = time.AfterFunc(botScreensSettle, a.replaceBotBubbles)
	})
}

// replaceBotBubbles moves what is on screen for each bot to where it now goes. A
// face being dragged is the user's to put down.
func (a *App) replaceBotBubbles() {
	if a.shuttingDown || a.windows == nil {
		return
	}
	a.botDragMu.Lock()
	dragged := ""
	if a.botDrag != nil {
		dragged = a.botDrag.botID
	}
	a.botDragMu.Unlock()
	for i, b := range a.ListBots() {
		if b.ID == dragged {
			continue
		}
		x, y := placeBubble(b, i, a.screens())
		if a.BotBubbleVisible(b.ID) {
			a.MoveBotBubble(b.ID, x, y)
		}
		if w, ok := a.windows.Get(appwin.BotChat(b.ID)); ok && w != nil && w.IsVisible() {
			a.PlaceBotOverlayChat(b.ID, x, y)
		}
	}
	a.emit("bot-overlay:synced")
}
