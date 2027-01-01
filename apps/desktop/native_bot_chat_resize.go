//go:build !engine

package main

import (
	"strings"
	"sync"
	"time"

	"qterm/internal/appwin"
	"qterm/internal/config"
)

// The bot chat popover is sized from a bottom corner, the one away from the
// face, so the edge beside the face and the top (where the arrow is) stay put.

const (
	botChatMaxWidth  = 760
	botChatMaxHeight = 900
)

type botChatResize struct {
	stepMu    sync.Mutex
	botID     string
	left      bool
	originX   int
	originY   int
	startX    int
	startY    int
	startW    int
	startH    int
	startedAt time.Time
	stop      chan struct{}
}

func clampInt(v, lo, hi int) int {
	if hi < lo {
		hi = lo
	}
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

// botChatSize is the popover size the user last left it at.
func (a *App) botChatSize() (int, int) {
	w, h := botChatWidth, botChatHeight
	if a != nil && a.store != nil {
		cfg := a.store.Get()
		if cfg.BotChatWidth > 0 {
			w = cfg.BotChatWidth
		}
		if cfg.BotChatHeight > 0 {
			h = cfg.BotChatHeight
		}
	}
	return clampInt(w, botChatMinWidth, botChatMaxWidth), clampInt(h, botChatMinH, botChatMaxHeight)
}

func (a *App) stepBotChatResize(r *botChatResize) {
	if a == nil || a.windows == nil || r == nil {
		return
	}
	r.stepMu.Lock()
	defer r.stepMu.Unlock()
	w, ok := a.windows.Get(appwin.BotChat(r.botID))
	if !ok || w == nil {
		return
	}
	cx, cy, ok := cursorScreenPoint()
	if !ok {
		return
	}
	area := a.workAreaForPoint(r.startX+r.startW/2, r.startY)
	dx := cx - r.originX
	if r.left {
		dx = -dx
	}
	// No further than the screen's edge on the side being pulled.
	room := area.X + area.Width - r.startX
	if r.left {
		room = r.startX + r.startW - area.X
	}
	width := clampInt(r.startW+dx, botChatMinWidth, min(botChatMaxWidth, room))
	height := clampInt(r.startH+cy-r.originY, botChatMinH, min(botChatMaxHeight, area.Y+area.Height-r.startY))
	x := r.startX
	if r.left {
		x = r.startX + r.startW - width
	}
	w.SetSize(width, height)
	w.SetPosition(x, r.startY)
}

// StartBotChatResize follows the cursor from a bottom corner ("left" or
// "right") of a bot's chat popover until EndBotChatResize.
func (a *App) StartBotChatResize(botID, corner string) bool {
	botID = strings.TrimSpace(botID)
	if a == nil || a.windows == nil || botID == "" {
		return false
	}
	w, ok := a.windows.Get(appwin.BotChat(botID))
	if !ok || w == nil || !w.IsVisible() {
		return false
	}
	ox, oy, ok := cursorScreenPoint()
	if !ok {
		return false
	}
	a.EndBotChatResize()
	x, y := w.Position()
	width, height := w.Size()
	r := &botChatResize{
		botID: botID, left: corner == "left",
		originX: ox, originY: oy, startX: x, startY: y, startW: width, startH: height,
		startedAt: time.Now(), stop: make(chan struct{}),
	}
	a.botDragMu.Lock()
	a.botResize = r
	a.botDragMu.Unlock()
	go func() {
		ticker := time.NewTicker(botDragTick)
		defer ticker.Stop()
		for {
			select {
			case <-r.stop:
				return
			case <-ticker.C:
				a.botDragMu.Lock()
				active := a.botResize == r
				a.botDragMu.Unlock()
				if !active {
					return
				}
				if time.Since(r.startedAt) > botDragLimit {
					a.EndBotChatResize()
					return
				}
				a.stepBotChatResize(r)
			}
		}
	}()
	return true
}

// EndBotChatResize stops following the cursor and keeps the size for next time.
func (a *App) EndBotChatResize() {
	if a == nil {
		return
	}
	a.botDragMu.Lock()
	r := a.botResize
	a.botResize = nil
	a.botDragMu.Unlock()
	if r == nil {
		return
	}
	a.stepBotChatResize(r)
	close(r.stop)
	if a.windows == nil || a.store == nil {
		return
	}
	w, ok := a.windows.Get(appwin.BotChat(r.botID))
	if !ok || w == nil {
		return
	}
	width, height := w.Size()
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.BotChatWidth = width
		cfg.BotChatHeight = height
	})
}
