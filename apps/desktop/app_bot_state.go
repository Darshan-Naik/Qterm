package main

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"qterm/internal/bots"
	"qterm/internal/config"
	"qterm/internal/orchestrators"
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
	// Unread is how many of its replies haven't been on screen yet.
	Unread int `json:"unread,omitempty"`
	// Others says there are more bots to go to than this one.
	Others bool `json:"others,omitempty"`
	// MoodUntil (ms) is when Mood wears off.
	MoodUntil int64 `json:"moodUntil,omitempty"`
	// Note is what the bot wants to say beside its face, if anything.
	Note *BotOverlayNote `json:"note,omitempty"`
	// ChatAnchor tells the chat popover which edge faces the bot and where its arrow sits.
	ChatAnchor *BotOverlayChatAnchor `json:"chatAnchor,omitempty"`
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

// botWait is what a bot has going that is stopped on the user.
type botWait struct{ key, title string }

// botJobStats counts what a bot has going, its jobs and what it runs in projects,
// and says which of it waits on the user, the first one named.
func (a *App) botJobStats(botID string) (live, needsYou int, waiting *botWait) {
	for _, j := range a.ListBotJobs() {
		if j.BotID != botID || !bots.LiveJob(j.Status) {
			continue
		}
		live++
		if bots.WaitingOnUser(j.Status, j.Question) {
			needsYou++
			if waiting == nil {
				waiting = &botWait{key: j.ID, title: j.Title}
			}
		}
	}
	if a.store == nil {
		return live, needsYou, waiting
	}
	for _, s := range a.store.Get().Sessions {
		if s.Archived || s.BotRun == nil || s.BotRun.BotID != botID || !s.BotRun.ReadOnly {
			continue
		}
		o, team := a.teamLedBy(s.ID)
		state := a.activity.State(s.ID)
		stopped := state.Blocked || (team && o.Status == orchestrators.StatusAwaitingApproval)
		if !stopped && !state.Busy() && !(team && o.Status == orchestrators.StatusActive) {
			continue
		}
		live++
		if !stopped {
			continue
		}
		needsYou++
		if waiting == nil {
			waiting = &botWait{key: s.ID, title: s.Name}
		}
	}
	return live, needsYou, waiting
}

func (a *App) snapshotBot(b config.BotMeta, index int) BotOverlaySnapshot {
	x, y := a.bubblePlace(b, index)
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
		Icon: b.Icon, Unread: b.Unread, Others: len(a.ListBots()) > 1,
	}
	if snap.Mood != "" && b.Expression != nil {
		snap.MoodUntil = b.Expression.Until
	}
	if waiting != nil {
		title := strings.TrimSpace(waiting.title)
		if title == "" {
			title = "A job is waiting on you"
		}
		snap.Note = &BotOverlayNote{
			Key:   waiting.key,
			Kind:  "needs-you",
			Title: "Needs your approval",
			Text:  title,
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

// SetBotMood puts a temporary face on a bot; "" takes it off.
func (a *App) SetBotMood(botID, mood string, durationMs int64) error {
	if durationMs <= 0 {
		durationMs = bots.MoodDefault.Milliseconds()
	}
	_, err := a.SetBotExpression(botID, mood, durationMs)
	return err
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

// BotOverlayChatAnchor places the chat popover's pointer arrow aimed at the bot bubble.
type BotOverlayChatAnchor struct {
	// Side is the card edge facing the bot: "left" or "right".
	Side string `json:"side"`
	// ArrowY is the vertical center of the arrow in chat window CSS px.
	ArrowY int `json:"arrowY"`
}
