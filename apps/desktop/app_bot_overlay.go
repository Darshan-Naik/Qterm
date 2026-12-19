package main

import (
	"fmt"
	"strings"
	"time"

	"qterm/internal/appwin"
	"qterm/internal/bots"
	"qterm/internal/config"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const (
	botBubbleSize      = 72
	botChatWidth       = 412
	botChatHeight      = 552
	botChatMinWidth    = 352
	botChatMinH        = 392
	botChatBubbleOverlap = 18
	botScreenEdge      = 12
	botDragThresholdPx = 4
	botDragTick        = 16 * time.Millisecond
	botDragLimit       = 20 * time.Second
	botChatReopenGuard = 400 * time.Millisecond
)

type botBubbleDrag struct {
	botID     string
	originX   int
	originY   int
	startX    int
	startY    int
	lastX     int
	lastY     int
	moved     bool
	startedAt time.Time
	stop      chan struct{}
}

// BotOverlaySnapshot is the quiet face / chat payload for overlay windows.
type BotOverlaySnapshot struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Purpose    string `json:"purpose,omitempty"`
	Color      string `json:"color"`
	SessionID  string `json:"sessionId"`
	ShowBubble bool   `json:"showBubble"`
	Mood       string `json:"mood,omitempty"`
	BubbleX    int    `json:"bubbleX"`
	BubbleY    int    `json:"bubbleY"`
	LiveJobs   int    `json:"liveJobs"`
	NeedsYou   bool   `json:"needsYou"`
	// NeedsYouJobs counts live jobs waiting on the user.
	NeedsYouJobs int `json:"needsYouJobs"`
	// Icon is the bot's face; empty picks one by name.
	Icon string `json:"icon,omitempty"`
	// LastPromptAt (ms) lets the face doze off after a quiet spell.
	LastPromptAt int64 `json:"lastPromptAt,omitempty"`
	// MoodUntil (ms) is when Mood wears off.
	MoodUntil int64 `json:"moodUntil,omitempty"`
	// Note is what the bot wants to say beside its face, if anything.
	Note *BotOverlayNote `json:"note,omitempty"`
	// ChatAnchor tells the chat popover which edge faces the bot and where its arrow sits.
	ChatAnchor *BotOverlayChatAnchor `json:"chatAnchor,omitempty"`
}

// BotOverlayChatAnchor places the chat popover's pointer arrow aimed at the bot bubble.
type BotOverlayChatAnchor struct {
	// Side is the card edge facing the bot: "left" or "right".
	Side string `json:"side"`
	// ArrowY is the vertical center of the arrow in chat window CSS px.
	ArrowY int `json:"arrowY"`
}

// BotOverlayNote is a short line beside a bot's face: a job waiting on the user.
type BotOverlayNote struct {
	// Key changes when the note does, so a dismissed note stays dismissed.
	Key   string `json:"key"`
	Kind  string `json:"kind"`
	Title string `json:"title"`
	Text  string `json:"text"`
	// Side is where the note sits relative to the face: left or right.
	Side string `json:"side"`
}

func botWantsBubble(b config.BotMeta) bool {
	return b.ShowBubble != nil && *b.ShowBubble
}

func (a *App) botByID(botID string) (config.BotMeta, bool) {
	botID = strings.TrimSpace(botID)
	if botID == "" || a.store == nil {
		return config.BotMeta{}, false
	}
	for _, b := range a.ListBots() {
		if b.ID == botID {
			return b, true
		}
	}
	return config.BotMeta{}, false
}

func (a *App) botMood(b config.BotMeta) string {
	if b.Expression == nil {
		return ""
	}
	if b.Expression.Until > 0 && time.Now().UnixMilli() > b.Expression.Until {
		return ""
	}
	return strings.TrimSpace(b.Expression.Mood)
}

func (a *App) botJobStats(botID string) (live, needsYou int, waiting *config.BotJobMeta) {
	for _, j := range a.ListBotJobs() {
		if j.BotID != botID || !bots.LiveJob(j.Status) {
			continue
		}
		live++
		if j.Status == bots.JobNeedsYou {
			needsYou++
			if waiting == nil {
				job := j
				waiting = &job
			}
		}
	}
	return live, needsYou, waiting
}

func screenWorkArea(s *application.Screen) application.Rect {
	if s == nil {
		return application.Rect{X: 0, Y: 0, Width: 1200, Height: 800}
	}
	if s.WorkArea.Width > 0 && s.WorkArea.Height > 0 {
		return s.WorkArea
	}
	if s.Bounds.Width > 0 && s.Bounds.Height > 0 {
		return s.Bounds
	}
	return application.Rect{X: s.X, Y: s.Y, Width: s.Size.Width, Height: s.Size.Height}
}

func (a *App) workAreaForPoint(x, y int) application.Rect {
	if a == nil || a.app == nil {
		return screenWorkArea(nil)
	}
	screens := a.app.Screen.GetAll()
	if len(screens) == 0 {
		return screenWorkArea(nil)
	}
	primary := screens[0]
	for _, s := range screens {
		if s.IsPrimary {
			primary = s
		}
		b := s.Bounds
		if b.Width <= 0 || b.Height <= 0 {
			b = application.Rect{X: s.X, Y: s.Y, Width: s.Size.Width, Height: s.Size.Height}
		}
		if x >= b.X && x < b.X+b.Width && y >= b.Y && y < b.Y+b.Height {
			return screenWorkArea(s)
		}
	}
	return screenWorkArea(primary)
}

func clampToRect(area application.Rect, width, height, x, y int) (int, int) {
	maxX := area.X + area.Width - width
	if maxX < area.X {
		maxX = area.X
	}
	maxY := area.Y + area.Height - height
	if maxY < area.Y {
		maxY = area.Y
	}
	if x < area.X {
		x = area.X
	} else if x > maxX {
		x = maxX
	}
	if y < area.Y {
		y = area.Y
	} else if y > maxY {
		y = maxY
	}
	return x, y
}

func (a *App) defaultBubblePos(index int) (x, y int) {
	area := a.workAreaForPoint(0, 0)
	if a != nil && a.app != nil {
		for _, s := range a.app.Screen.GetAll() {
			if s.IsPrimary {
				area = screenWorkArea(s)
				break
			}
		}
	}
	x = area.X + area.Width - botBubbleSize - botScreenEdge
	y = area.Y + (area.Height*4)/10 - botBubbleSize/2 + index*botBubbleSize
	return clampToRect(area, botBubbleSize, botBubbleSize, x, y)
}

func (a *App) resolveBubblePos(b config.BotMeta, index int) (x, y int) {
	if b.BubbleX != nil && b.BubbleY != nil {
		return *b.BubbleX, *b.BubbleY
	}
	return a.defaultBubblePos(index)
}

func (a *App) snapshotBot(b config.BotMeta, index int) BotOverlaySnapshot {
	x, y := a.resolveBubblePos(b, index)
	live, needs, waiting := a.botJobStats(b.ID)
	color := strings.TrimSpace(b.Color)
	if color == "" {
		color = "#5B8DEF"
	}
	snap := BotOverlaySnapshot{
		ID: b.ID, Name: b.Name, Purpose: b.Purpose, Color: color,
		SessionID: b.SessionID, ShowBubble: botWantsBubble(b),
		Mood: a.botMood(b), BubbleX: x, BubbleY: y,
		LiveJobs: live, NeedsYou: needs > 0, NeedsYouJobs: needs,
		Icon: b.Icon, LastPromptAt: b.LastPromptAt,
	}
	if snap.Mood != "" && b.Expression != nil {
		snap.MoodUntil = b.Expression.Until
	}
	if waiting != nil {
		text := strings.TrimSpace(waiting.Question)
		if text == "" {
			text = "Waiting on you"
		}
		snap.Note = &BotOverlayNote{
			Key:   waiting.ID + ":" + text,
			Kind:  "needs-you",
			Title: strings.TrimSpace(waiting.Title),
			Text:  text,
			Side:  a.botNoteSide(x, y),
		}
	} else if n := a.botChatNote(b.ID); n != nil {
		n.Side = a.botNoteSide(x, y)
		snap.Note = n
	}
	a.botChatDismissMu.Lock()
	if anchor, ok := a.botChatAnchors[b.ID]; ok {
		cp := anchor
		snap.ChatAnchor = &cp
	}
	a.botChatDismissMu.Unlock()
	return snap
}

// GetBotOverlay returns face/chat state for one bot.
func (a *App) GetBotOverlay(botID string) (BotOverlaySnapshot, error) {
	b, ok := a.botByID(botID)
	if !ok {
		return BotOverlaySnapshot{}, fmt.Errorf("bot not found")
	}
	index := 0
	for i, other := range a.ListBots() {
		if other.ID == b.ID {
			index = i
			break
		}
	}
	return a.snapshotBot(b, index), nil
}

// SetBotShowBubble toggles the floating face for a bot and syncs windows.
func (a *App) SetBotShowBubble(botID string, show bool) error {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return fmt.Errorf("bot not found")
	}
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Bots {
			if cfg.Bots[i].ID != botID {
				continue
			}
			found = true
			v := show
			cfg.Bots[i].ShowBubble = &v
			return
		}
	})
	if !found {
		return fmt.Errorf("bot not found")
	}
	a.setBotPutAway(botID, false)
	if show {
		if !a.mainInFront() {
			_ = a.ShowBotBubble(botID)
		}
	} else {
		a.HideBotBubble(botID)
		a.HideBotOverlayChat(botID)
	}
	if a.app != nil {
		a.emit("bots:changed")
		a.emit("bot-overlay:changed", botID)
	}
	return nil
}

// SaveBotBubblePosition remembers where the user dragged a face.
func (a *App) SaveBotBubblePosition(botID string, x, y int) error {
	botID = strings.TrimSpace(botID)
	if botID == "" {
		return fmt.Errorf("bot not found")
	}
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Bots {
			if cfg.Bots[i].ID != botID {
				continue
			}
			found = true
			bx, by := x, y
			cfg.Bots[i].BubbleX = &bx
			cfg.Bots[i].BubbleY = &by
			return
		}
	})
	if !found {
		return fmt.Errorf("bot not found")
	}
	return nil
}

// MoveBotBubble repositions a live bubble window (drag path).
func (a *App) MoveBotBubble(botID string, x, y int) {
	if a == nil || a.windows == nil {
		return
	}
	w, ok := a.windows.Get(appwin.BotBubble(botID))
	if !ok || w == nil {
		return
	}
	w.SetPosition(x, y)
	a.placeBotNote(botID, x, y)
}

func (a *App) stepBotBubbleDrag(d *botBubbleDrag) {
	if a == nil || a.windows == nil || d == nil {
		return
	}
	cx, cy, ok := cursorScreenPoint()
	if !ok {
		return
	}
	dx := cx - d.originX
	dy := cy - d.originY
	if !d.moved && dx*dx+dy*dy < botDragThresholdPx*botDragThresholdPx {
		return
	}
	d.moved = true
	nx := d.startX + dx
	ny := d.startY + dy
	if nx == d.lastX && ny == d.lastY {
		return
	}
	d.lastX = nx
	d.lastY = ny
	if w, ok := a.windows.Get(appwin.BotBubble(d.botID)); ok && w != nil {
		w.SetPosition(nx, ny)
		a.placeBotNote(d.botID, nx, ny)
	}
}

// StartBotBubbleDrag tracks the OS cursor so dragging a small floating face
// works reliably across screens and never loses pointer capture.
func (a *App) StartBotBubbleDrag(botID string) bool {
	botID = strings.TrimSpace(botID)
	if a == nil || a.windows == nil || botID == "" {
		return false
	}
	w, ok := a.windows.Get(appwin.BotBubble(botID))
	if !ok || w == nil {
		return false
	}
	originX, originY, ok := cursorScreenPoint()
	if !ok {
		return false
	}
	a.EndBotBubbleDrag()
	a.HideBotNote(botID)
	startX, startY := w.Position()
	d := &botBubbleDrag{
		botID:     botID,
		originX:   originX,
		originY:   originY,
		startX:    startX,
		startY:    startY,
		lastX:     startX,
		lastY:     startY,
		startedAt: time.Now(),
		stop:      make(chan struct{}),
	}
	a.botDragMu.Lock()
	a.botDrag = d
	a.botDragMu.Unlock()

	go func() {
		ticker := time.NewTicker(botDragTick)
		defer ticker.Stop()
		for {
			select {
			case <-d.stop:
				return
			case <-ticker.C:
				a.botDragMu.Lock()
				active := a.botDrag == d
				if active && time.Since(d.startedAt) > botDragLimit {
					a.botDragMu.Unlock()
					a.EndBotBubbleDrag()
					return
				}
				if active {
					a.stepBotBubbleDrag(d)
				}
				a.botDragMu.Unlock()
				if !active {
					return
				}
			}
		}
	}()
	return true
}

// EndBotBubbleDrag finishes an active cursor drag, clamps the bubble inside its
// display work area, persists the new position, and reports whether it moved.
func (a *App) EndBotBubbleDrag() bool {
	if a == nil {
		return false
	}
	a.botDragMu.Lock()
	d := a.botDrag
	if d == nil {
		a.botDragMu.Unlock()
		return false
	}
	a.stepBotBubbleDrag(d)
	a.botDrag = nil
	close(d.stop)
	moved := d.moved
	botID := d.botID
	a.botDragMu.Unlock()

	if !moved || a.windows == nil {
		return moved
	}
	if w, ok := a.windows.Get(appwin.BotBubble(botID)); ok && w != nil {
		x, y := w.Position()
		area := a.workAreaForPoint(x+botBubbleSize/2, y+botBubbleSize/2)
		cx, cy := clampToRect(area, botBubbleSize, botBubbleSize, x, y)
		if cx != x || cy != y {
			w.SetPosition(cx, cy)
		}
		_ = a.SaveBotBubblePosition(botID, cx, cy)
		a.placeBotNote(botID, cx, cy)
	}
	return true
}

// ToggleBotOverlayChat opens or closes the floating chat popover for a bot,
// guarding against immediately reopening right after focus-loss dismissed it.
func (a *App) ToggleBotOverlayChat(botID string) error {
	botID = strings.TrimSpace(botID)
	if a == nil || a.windows == nil || botID == "" {
		return nil
	}
	if w, ok := a.windows.Get(appwin.BotChat(botID)); ok && w != nil && w.IsVisible() {
		a.HideBotOverlayChat(botID)
		return nil
	}
	a.botChatDismissMu.Lock()
	dismissedAt := a.botChatDismissed[botID]
	delete(a.botChatDismissed, botID)
	a.botChatDismissMu.Unlock()
	if !dismissedAt.IsZero() && time.Since(dismissedAt) < botChatReopenGuard {
		return nil
	}
	return a.OpenBotOverlayChat(botID)
}

// PlaceBotOverlayChat anchors the chat popover beside the bot's face, clamped to its screen.
func (a *App) PlaceBotOverlayChat(botID string, anchorX, anchorY int) {
	if a == nil || a.windows == nil {
		return
	}
	w, ok := a.windows.Get(appwin.BotChat(botID))
	if !ok || w == nil {
		return
	}
	if bw, ok := a.windows.Get(appwin.BotBubble(botID)); ok && bw != nil && bw.IsVisible() {
		anchorX, anchorY = bw.Position()
	}
	chatW, chatH := a.botChatSize()
	w.SetSize(chatW, chatH)
	area := a.workAreaForPoint(anchorX+botBubbleSize/2, anchorY+botBubbleSize/2)
	onRightHalf := anchorX+botBubbleSize/2 > area.X+area.Width/2
	x := anchorX + botBubbleSize - botChatBubbleOverlap
	side := "left"
	if onRightHalf {
		x = anchorX - chatW + botChatBubbleOverlap
		side = "right"
	}
	// Align the bot's center roughly with the popover header row (arrowY ≈ 40px).
	y := anchorY - 4
	x, y = clampToRect(area, chatW, chatH, x, y)
	w.SetPosition(x, y)

	arrowY := (anchorY + botBubbleSize/2) - y
	if arrowY < 36 {
		arrowY = 36
	} else if arrowY > chatH-36 {
		arrowY = chatH - 36
	}
	anchor := BotOverlayChatAnchor{Side: side, ArrowY: arrowY}
	a.botChatDismissMu.Lock()
	if a.botChatAnchors == nil {
		a.botChatAnchors = map[string]BotOverlayChatAnchor{}
	}
	a.botChatAnchors[botID] = anchor
	a.botChatDismissMu.Unlock()
	if a.app != nil {
		a.emit("bot-overlay:chat-anchor", map[string]any{
			"botId":  botID,
			"side":   anchor.Side,
			"arrowY": anchor.ArrowY,
		})
	}
}

// SetBotMood puts a temporary face on a bot and refreshes its bubble.
func (a *App) SetBotMood(botID, mood string, durationMs int64) error {
	botID = strings.TrimSpace(botID)
	mood = strings.TrimSpace(mood)
	if botID == "" {
		return fmt.Errorf("bot not found")
	}
	if durationMs <= 0 {
		durationMs = 8000
	}
	found := false
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Bots {
			if cfg.Bots[i].ID != botID {
				continue
			}
			found = true
			if mood == "" {
				cfg.Bots[i].Expression = nil
				return
			}
			cfg.Bots[i].Expression = &config.BotExpression{
				Mood:  mood,
				Until: time.Now().UnixMilli() + durationMs,
			}
			return
		}
	})
	if !found {
		return fmt.Errorf("bot not found")
	}
	if a.app != nil {
		a.emit("bots:changed")
		a.emit("bot-overlay:changed", botID)
	}
	return nil
}

// ShowBotBubble creates (if needed) and shows a bot's floating face.
func (a *App) ShowBotBubble(botID string) error {
	botID = strings.TrimSpace(botID)
	b, ok := a.botByID(botID)
	if !ok {
		return fmt.Errorf("bot not found")
	}
	if a.windows == nil || a.app == nil {
		return fmt.Errorf("app is not ready")
	}
	index := 0
	for i, other := range a.ListBots() {
		if other.ID == botID {
			index = i
			break
		}
	}
	snap := a.snapshotBot(b, index)
	w, err := a.ensureBotBubbleWindow(botID, snap.Name)
	if err != nil {
		return err
	}
	w.SetPosition(snap.BubbleX, snap.BubbleY)
	w.Show()
	makeOverlayWindowTransparent(w.NativeWindow())
	a.emit("bot-overlay:bubble-shown", botID)
	return nil
}

// HideBotBubble hides a bot's floating face when present.
func (a *App) HideBotBubble(botID string) {
	a.HideNamedWindow(appwin.BotBubble(botID))
	a.HideBotNote(botID)
}

// BotBubbleVisible reports whether a bubble window is showing.
func (a *App) BotBubbleVisible(botID string) bool {
	if a == nil || a.windows == nil {
		return false
	}
	w, ok := a.windows.Get(appwin.BotBubble(botID))
	return ok && w != nil && w.IsVisible()
}

// OpenBotOverlayChat opens the floating chat popover for a bot.
func (a *App) OpenBotOverlayChat(botID string) error {
	botID = strings.TrimSpace(botID)
	b, ok := a.botByID(botID)
	if !ok {
		return fmt.Errorf("bot not found")
	}
	if a.windows == nil || a.app == nil {
		return fmt.Errorf("app is not ready")
	}
	index := 0
	for i, other := range a.ListBots() {
		if other.ID == botID {
			index = i
			break
		}
	}
	snap := a.snapshotBot(b, index)
	w, err := a.ensureBotChatWindow(botID, snap.Name)
	if err != nil {
		return err
	}
	a.PlaceBotOverlayChat(botID, snap.BubbleX, snap.BubbleY)
	// Opening the chat reads what the note had to say.
	a.botLiveNoteMu.Lock()
	delete(a.botLiveNotes, botID)
	a.botLiveNoteMu.Unlock()
	w.Show()
	makeOverlayWindowTransparent(w.NativeWindow())
	w.Focus()
	a.emit("bot-overlay:chat-shown", botID)
	return nil
}

// HideBotOverlayChat hides a bot's floating chat popover.
func (a *App) HideBotOverlayChat(botID string) {
	// Closed mid-pull: keep the size it had got to.
	a.EndBotChatResize()
	a.HideNamedWindow(appwin.BotChat(botID))
	if a != nil && a.app != nil {
		a.emit("bot-overlay:chat-hidden", strings.TrimSpace(botID))
	}
}

// ToggleBotBubbles shows or hides every bot that opted into a face.
func (a *App) ToggleBotBubbles() error {
	if a == nil || a.windows == nil {
		return fmt.Errorf("app is not ready")
	}
	anyVisible := false
	for _, b := range a.ListBots() {
		if !botWantsBubble(b) {
			continue
		}
		if a.BotBubbleVisible(b.ID) {
			anyVisible = true
			break
		}
	}
	if anyVisible {
		a.HideAllBotOverlays()
		return nil
	}
	a.clearAllBotPutAway()
	return a.SyncBotOverlays()
}

// HideAllBotOverlays hides every bot bubble and chat overlay window.
func (a *App) HideAllBotOverlays() {
	if a == nil || a.windows == nil || a.app == nil {
		return
	}
	a.HideBotBubbleMenu()
	for _, b := range a.ListBots() {
		a.HideBotBubble(b.ID)
		a.HideBotOverlayChat(b.ID)
	}
}

// SyncBotOverlays ensures bubble windows match ShowBubble prefs.
func (a *App) SyncBotOverlays() error {
	if a == nil || a.windows == nil || a.app == nil {
		return nil
	}
	front := a.mainInFront()
	for _, b := range a.ListBots() {
		if botWantsBubble(b) && !a.isBotPutAway(b.ID) {
			if front {
				a.HideBotBubble(b.ID)
				continue
			}
			if err := a.ShowBotBubble(b.ID); err != nil {
				return err
			}
			continue
		}
		a.HideBotBubble(b.ID)
		a.HideBotOverlayChat(b.ID)
	}
	a.emit("bot-overlay:synced")
	return nil
}

func (a *App) ensureBotBubbleWindow(botID, title string) (application.Window, error) {
	name := appwin.BotBubble(botID)
	if w, ok := a.windows.Get(name); ok && w != nil {
		return w, nil
	}
	if title == "" {
		title = "Bot"
	}
	w, err := a.windows.Ensure(application.WebviewWindowOptions{
		Name:             name,
		Title:            title,
		Width:            botBubbleSize,
		Height:           botBubbleSize,
		MinWidth:         botBubbleSize,
		MaxWidth:         botBubbleSize,
		MinHeight:        botBubbleSize,
		MaxHeight:        botBubbleSize,
		Frameless:        true,
		AlwaysOnTop:      true,
		DisableResize:    true,
		BackgroundType:   application.BackgroundTypeTransparent,
		BackgroundColour: application.NewRGBA(0, 0, 0, 0),
		URL:              "/?window=bot-bubble&bot=" + botID,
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
		a.HideBotBubble(botID)
		a.HideBotOverlayChat(botID)
	})
	return w, nil
}

func (a *App) ensureBotChatWindow(botID, title string) (application.Window, error) {
	name := appwin.BotChat(botID)
	if w, ok := a.windows.Get(name); ok && w != nil {
		return w, nil
	}
	if title == "" {
		title = "Bot chat"
	}
	chatW, chatH := a.botChatSize()
	w, err := a.windows.Ensure(application.WebviewWindowOptions{
		Name:             name,
		Title:            title,
		Width:            chatW,
		Height:           chatH,
		MinWidth:         botChatMinWidth,
		MinHeight:        botChatMinH,
		Frameless:        true,
		AlwaysOnTop:      true,
		HideOnFocusLost:  true,
		HideOnEscape:     true,
		BackgroundType:   application.BackgroundTypeTransparent,
		BackgroundColour: application.NewRGBA(0, 0, 0, 0),
		URL:              "/?window=bot-chat&bot=" + botID,
		Hidden:           true,
		Mac: application.MacWindow{
			Backdrop:      application.MacBackdropTransparent,
			DisableShadow: true,
			CornerType:    application.MacWindowCornerTypeSquare,
			TitleBar:      application.MacTitleBarHidden,
			Appearance:    application.NSAppearanceNameDarkAqua,
			WindowClass:   application.MacWindowClassPanel,
			PanelPreferences: application.MacPanelPreferences{
				FloatingPanel:          true,
				NonActivating:          true,
				BecomesKeyOnlyIfNeeded: true,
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
	w.OnWindowEvent(events.Common.WindowLostFocus, func(_ *application.WindowEvent) {
		a.botChatDismissMu.Lock()
		if a.botChatDismissed == nil {
			a.botChatDismissed = map[string]time.Time{}
		}
		a.botChatDismissed[botID] = time.Now()
		a.botChatDismissMu.Unlock()
		if a.app != nil {
			a.emit("bot-overlay:chat-hidden", botID)
		}
	})
	w.OnWindowEvent(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if e != nil {
			e.Cancel()
		}
		a.HideBotOverlayChat(botID)
	})
	return w, nil
}

func (a *App) hideOverlaysForBot(botID string) {
	a.HideBotBubble(botID)
	a.HideBotOverlayChat(botID)
	a.botMenuMu.Lock()
	same := a.botMenuBotID == botID
	a.botMenuMu.Unlock()
	if same {
		a.HideBotBubbleMenu()
	}
}
