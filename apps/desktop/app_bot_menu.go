package main

import (
	"fmt"
	"sort"
	"strings"

	"qterm/internal/appwin"
	"qterm/internal/config"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const (
	botMenuWidth  = 276
	botMenuHeight = 148
	// botMenuInset matches the transparent shadow padding around the card.
	botMenuInset = 10
)

// BotOverlayMenuState describes the bot whose floating right-click menu is open.
type BotOverlayMenuState struct {
	BotID   string `json:"botId"`
	BotName string `json:"botName"`
}

func (a *App) isBotPutAway(botID string) bool {
	if a == nil || botID == "" {
		return false
	}
	a.botPutAwayMu.Lock()
	defer a.botPutAwayMu.Unlock()
	return a.botPutAway[botID]
}

func (a *App) setBotPutAway(botID string, putAway bool) bool {
	if a == nil || botID == "" {
		return false
	}
	a.botPutAwayMu.Lock()
	if a.botPutAway[botID] == putAway {
		a.botPutAwayMu.Unlock()
		return false
	}
	if a.botPutAway == nil {
		a.botPutAway = map[string]bool{}
	}
	if putAway {
		a.botPutAway[botID] = true
	} else {
		delete(a.botPutAway, botID)
	}
	a.botPutAwayMu.Unlock()
	a.saveBotPutAway()
	return true
}

// loadBotPutAway brings back which bots stay hidden until they need the user:
// the app starting again is not a bot asking.
func (a *App) loadBotPutAway() {
	if a.store == nil {
		return
	}
	a.botPutAwayMu.Lock()
	defer a.botPutAwayMu.Unlock()
	a.botPutAway = map[string]bool{}
	for _, id := range a.store.Get().PutAwayBots {
		a.botPutAway[id] = true
	}
}

func (a *App) saveBotPutAway() {
	if a.store == nil {
		return
	}
	ids := a.ListPutAwayBots()
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.PutAwayBots = ids })
}

func (a *App) clearAllBotPutAway() {
	if a == nil {
		return
	}
	a.botPutAwayMu.Lock()
	clear(a.botPutAway)
	a.botPutAwayMu.Unlock()
	a.saveBotPutAway()
}

// ListPutAwayBots returns bot IDs currently hidden until they need the user.
func (a *App) ListPutAwayBots() []string {
	if a == nil {
		return []string{}
	}
	a.botPutAwayMu.Lock()
	ids := make([]string, 0, len(a.botPutAway))
	for id, hidden := range a.botPutAway {
		if hidden {
			ids = append(ids, id)
		}
	}
	a.botPutAwayMu.Unlock()
	sort.Strings(ids)
	return ids
}

// PutAwayBotBubble hides a bot's floating face until it needs the user again.
// It stays that way across launches.
func (a *App) PutAwayBotBubble(botID string, putAway bool) error {
	botID = strings.TrimSpace(botID)
	if _, ok := a.botByID(botID); !ok {
		return fmt.Errorf("bot not found")
	}
	a.setBotPutAway(botID, putAway)
	if putAway {
		a.hideOverlaysForBot(botID)
	} else {
		a.revealBotBubble(botID)
	}
	if a.app != nil {
		a.emit("bots:changed")
		a.emit("bot-overlay:changed", botID)
	}
	return nil
}

// ShowBotBubbleNow brings a put-away (or hidden) bot bubble back onto the desktop.
func (a *App) ShowBotBubbleNow(botID string) error {
	botID = strings.TrimSpace(botID)
	b, ok := a.botByID(botID)
	if !ok {
		return fmt.Errorf("bot not found")
	}
	if !a.botBubblesOn() {
		if err := a.SaveBotBubbles(true); err != nil {
			return err
		}
	}
	a.setBotPutAway(botID, false)
	if !botWantsBubble(b) {
		return a.SetBotShowBubble(botID, true)
	}
	if a.windows != nil && a.app != nil {
		if err := a.ShowBotBubble(botID); err != nil {
			return err
		}
	}
	if a.app != nil {
		a.emit("bots:changed")
		a.emit("bot-overlay:changed", botID)
	}
	return nil
}

// wakeBotBubble restores a bot's floating face when it was hidden until needed.
func (a *App) wakeBotBubble(botID string) {
	botID = strings.TrimSpace(botID)
	if a == nil || botID == "" {
		return
	}
	if !a.setBotPutAway(botID, false) {
		return
	}
	b, ok := a.botByID(botID)
	if !ok || !botWantsBubble(b) {
		return
	}
	if a.windows != nil && a.app != nil {
		a.revealBotBubble(botID)
		a.emit("bots:changed")
		a.emit("bot-overlay:changed", botID)
	}
}

// wakeBotBubbleForSession wakes a put-away bot when its own session needs attention.
func (a *App) wakeBotBubbleForSession(sessionID string) {
	sessionID = strings.TrimSpace(sessionID)
	if a == nil || sessionID == "" || a.store == nil {
		return
	}
	for _, b := range a.ListBots() {
		if b.SessionID == sessionID {
			a.wakeBotBubble(b.ID)
			return
		}
	}
}

// GetBotBubbleMenu returns the bot currently targeted by the floating menu, if any.
func (a *App) GetBotBubbleMenu() *BotOverlayMenuState {
	if a == nil {
		return nil
	}
	a.botMenuMu.Lock()
	botID := a.botMenuBotID
	a.botMenuMu.Unlock()
	if botID == "" {
		return nil
	}
	b, ok := a.botByID(botID)
	if !ok {
		return nil
	}
	return &BotOverlayMenuState{BotID: b.ID, BotName: b.Name}
}

// OpenBotBubbleMenu opens the floating right-click menu next to the cursor
// (above fullscreen spaces too, where a native NSMenu cannot attach to a panel).
func (a *App) OpenBotBubbleMenu(botID string) error {
	botID = strings.TrimSpace(botID)
	b, ok := a.botByID(botID)
	if !ok {
		return fmt.Errorf("bot not found")
	}
	if a.windows == nil || a.app == nil {
		return fmt.Errorf("app is not ready")
	}
	a.EndBotBubbleDrag()
	a.HideBotNote(botID)

	w, err := a.ensureBotMenuWindow()
	if err != nil {
		return err
	}

	px, py, haveCursor := cursorScreenPoint()
	if !haveCursor {
		if bw, ok := a.windows.Get(appwin.BotBubble(botID)); ok && bw != nil {
			bx, by := bw.Position()
			px, py = bx+botBubbleSize/2, by+botBubbleSize/2
		}
	}
	area := a.workAreaForPoint(px, py)
	x := px - botMenuInset
	if px > area.X+area.Width/2 {
		x = px - botMenuWidth + botMenuInset
	}
	y := py - botMenuInset
	x, y = clampToRect(area, botMenuWidth, botMenuHeight, x, y)

	a.botMenuMu.Lock()
	a.botMenuBotID = b.ID
	a.botMenuMu.Unlock()

	a.emit("bot-overlay:menu", BotOverlayMenuState{BotID: b.ID, BotName: b.Name})
	w.SetPosition(x, y)
	appwin.ShowOverlay(w)
	w.Focus()
	return nil
}

// HideBotBubbleMenu hides the floating bot right-click menu.
func (a *App) HideBotBubbleMenu() {
	if a == nil {
		return
	}
	a.botMenuMu.Lock()
	a.botMenuBotID = ""
	a.botMenuMu.Unlock()
	a.HideNamedWindow(appwin.BotMenu)
}

// PickBotBubbleMenu runs an action chosen from the floating bot right-click menu.
func (a *App) PickBotBubbleMenu(botID, choice string) error {
	if a == nil {
		return nil
	}
	a.botMenuMu.Lock()
	fallbackID := a.botMenuBotID
	a.botMenuBotID = ""
	a.botMenuMu.Unlock()
	a.HideNamedWindow(appwin.BotMenu)

	botID = strings.TrimSpace(botID)
	if botID == "" {
		botID = fallbackID
	}
	choice = strings.TrimSpace(choice)
	if botID == "" || choice == "" {
		return nil
	}
	switch choice {
	case "hide-until-needed":
		return a.PutAwayBotBubble(botID, true)
	case "hide-bot":
		return a.SetBotShowBubble(botID, false)
	case "open-bot":
		b, ok := a.botByID(botID)
		if !ok {
			return fmt.Errorf("bot not found")
		}
		a.HideBotOverlayChat(botID)
		a.revealWindow()
		if b.SessionID != "" && a.app != nil {
			a.emit("app:focus-session", b.SessionID)
		}
		return nil
	default:
		return nil
	}
}

func (a *App) ensureBotMenuWindow() (application.Window, error) {
	if w, ok := a.windows.Get(appwin.BotMenu); ok && w != nil {
		return w, nil
	}
	return a.windows.EnsureOverlay(appwin.Overlay{
		Name:        appwin.BotMenu,
		Title:       "Bot menu",
		URL:         "/?window=bot-menu",
		Width:       botMenuWidth,
		Height:      botMenuHeight,
		Level:       application.MacWindowLevelPopUpMenu,
		Dismissable: true,
		KeyIfNeeded: true,
		OnClose:     a.HideBotBubbleMenu,
	}, func(w application.Window) {
		w.OnWindowEvent(events.Common.WindowLostFocus, func(_ *application.WindowEvent) {
			a.botMenuMu.Lock()
			a.botMenuBotID = ""
			a.botMenuMu.Unlock()
		})
	})
}
