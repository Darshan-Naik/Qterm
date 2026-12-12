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
	botBubbleSize   = 72
	botChatWidth    = 380
	botChatHeight   = 520
	botChatMinWidth = 320
	botChatMinH     = 360
)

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

func (a *App) defaultBubblePos(index int) (x, y int) {
	// Stack from the lower-right of the primary screen when known.
	margin := 24
	gap := 12
	x = 1200 - margin - botBubbleSize
	y = 800 - margin - botBubbleSize - index*(botBubbleSize+gap)
	if y < margin {
		y = margin
	}
	if a == nil || a.app == nil {
		return x, y
	}
	screens := a.app.Screen.GetAll()
	if len(screens) == 0 {
		return x, y
	}
	s := screens[0]
	for _, cand := range screens {
		if cand.IsPrimary {
			s = cand
			break
		}
	}
	x = s.X + s.Size.Width - margin - botBubbleSize
	y = s.Y + s.Size.Height - margin - botBubbleSize - index*(botBubbleSize+gap)
	if y < s.Y+margin {
		y = s.Y + margin
	}
	return x, y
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
	}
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
	if show {
		_ = a.ShowBotBubble(botID)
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

// PlaceBotOverlayChat anchors the chat popover near a screen point (usually the bubble).
func (a *App) PlaceBotOverlayChat(botID string, anchorX, anchorY int) {
	if a == nil || a.windows == nil {
		return
	}
	w, ok := a.windows.Get(appwin.BotChat(botID))
	if !ok || w == nil {
		return
	}
	x := anchorX - botChatWidth + botBubbleSize
	y := anchorY - botChatHeight - 12
	if y < 24 {
		y = anchorY + botBubbleSize + 12
	}
	if x < 24 {
		x = 24
	}
	w.SetPosition(x, y)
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
	w.Show()
	w.Focus()
	a.emit("bot-overlay:chat-shown", botID)
	return nil
}

// HideBotOverlayChat hides a bot's floating chat popover.
func (a *App) HideBotOverlayChat(botID string) {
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
	return a.SyncBotOverlays()
}

// HideAllBotOverlays hides every bot bubble and chat overlay window.
func (a *App) HideAllBotOverlays() {
	if a == nil || a.windows == nil || a.app == nil {
		return
	}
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
	for i, b := range a.ListBots() {
		if botWantsBubble(b) {
			if err := a.ShowBotBubble(b.ID); err != nil {
				return err
			}
			_ = i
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
	a.ensureBotBubbleMenu()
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
		BackgroundColour: application.NewRGBA(0, 0, 0, 0),
		URL:              "/?window=bot-bubble&bot=" + botID,
		Hidden:           true,
		Mac: application.MacWindow{
			Backdrop:   application.MacBackdropTransparent,
			TitleBar:   application.MacTitleBarHidden,
			Appearance: application.NSAppearanceNameDarkAqua,
		},
		Windows: application.WindowsWindow{
			HiddenOnTaskbar: true,
		},
	})
	if err != nil {
		return nil, err
	}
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
	w, err := a.windows.Ensure(application.WebviewWindowOptions{
		Name:             name,
		Title:            title,
		Width:            botChatWidth,
		Height:           botChatHeight,
		MinWidth:         botChatMinWidth,
		MinHeight:        botChatMinH,
		Frameless:        true,
		AlwaysOnTop:      true,
		BackgroundColour: application.NewRGB(28, 28, 28),
		URL:              "/?window=bot-chat&bot=" + botID,
		Hidden:           true,
		Mac: application.MacWindow{
			Backdrop:   application.MacBackdropTransparent,
			TitleBar:   application.MacTitleBarHidden,
			Appearance: application.NSAppearanceNameDarkAqua,
		},
		Windows: application.WindowsWindow{
			HiddenOnTaskbar: true,
		},
	})
	if err != nil {
		return nil, err
	}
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
}
