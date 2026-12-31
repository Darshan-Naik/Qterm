package main

import (
	"time"

	"qterm/internal/appwin"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/notch"
	"qterm/internal/notch/panel"
	"qterm/internal/notify"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// Bindings and wiring for the notch. What it shows and when is decided in
// internal/notch; its windows are internal/notch/panel.

// notchChangedEvent tells the settings page the notch came, went or changed.
const notchChangedEvent = "notch:changed"

// notchFrontSettle is how long after losing the keyboard Qterm counts as left.
// Going from one of its windows to another passes through having none.
const notchFrontSettle = 120 * time.Millisecond

// initNotch makes the notch, which stays off until startNotch.
func (a *App) initNotch() {
	if a.windows == nil {
		return
	}
	a.notchDesk = panel.NewDesk(a.windows, cursorScreenPoint)
	a.notch = notch.New(notch.Options{
		Desk: a.notchDesk,
		Fallback: func(n notch.Notice) {
			if a.poster != nil && !a.appIsFront() {
				a.poster.Post(notify.Note{ID: "reply-" + n.SessionID, Title: n.Title, Body: n.Body, SessionID: n.SessionID})
			}
		},
	})
}

// startNotch opens it once the native app runs and screens can be read.
func (a *App) startNotch() {
	if a.notch == nil {
		return
	}
	a.notchDesk.Report(a.notch.PointerMoved, a.notch.KeyboardLost)
	feed := notchFeed{a}
	a.notch.Follow(feed)
	pokeBots, _ := a.notch.Gather(func() { a.notch.SetBots(a.notchBots()) })
	feed.Subscribe(pokeBots)
	a.app.Event.On("bots:changed", func(*application.CustomEvent) { pokeBots() })
	pokeBots()
	a.app.Event.OnApplicationEvent(events.Mac.ApplicationDidChangeScreenParameters, func(*application.ApplicationEvent) {
		a.syncNotch()
	})
	a.syncNotch()
	a.syncNotchFront()
}

func (a *App) stopNotch() {
	if a.notch != nil {
		a.notch.Close()
	}
}

func (a *App) notchMode() string {
	if a.store == nil {
		return config.DefaultNotchMode
	}
	return config.NormalizeNotchMode(a.store.Get().NotchMode)
}

func notchDisplays() []notch.Display {
	return notch.Displays(application.InvokeSyncWithResult(panel.Screens))
}

// syncNotch matches the panels to the setting and the screens connected.
func (a *App) syncNotch() {
	if a.notch == nil || a.app == nil || a.shuttingDown {
		return
	}
	a.notchSyncMu.Lock()
	defer a.notchSyncMu.Unlock()
	mode := a.notchMode()
	displays := []notch.Display{}
	if mode != config.NotchOff {
		displays = notchDisplays()
	}
	a.notch.SetMode(notch.Mode(mode))
	a.notch.SetDisplays(displays)
	a.emit(notchChangedEvent)
}

// syncNotchFront keeps the notch out of the way while one of Qterm's own
// windows is in use. It hides at once, so switching to Qterm never shows it
// for a beat, and comes back once the user has really left.
func (a *App) syncNotchFront() {
	if a == nil || a.notch == nil || a.app == nil {
		return
	}
	a.notchFrontMu.Lock()
	if a.notchFrontTimer != nil {
		a.notchFrontTimer.Stop()
		a.notchFrontTimer = nil
	}
	a.notchFrontMu.Unlock()
	if a.workWindowFocused() {
		a.notch.SetInFront(true)
		return
	}
	a.notchFrontMu.Lock()
	defer a.notchFrontMu.Unlock()
	a.notchFrontTimer = time.AfterFunc(notchFrontSettle, func() {
		a.notch.SetInFront(a.workWindowFocused())
	})
}

// workWindowFocused reports whether a window the user works in has the
// keyboard, as opposed to a panel floating over another app.
func (a *App) workWindowFocused() bool {
	for _, w := range a.app.Window.GetAll() {
		if !appwin.IsOverlay(w.Name()) && w.IsFocused() {
			return true
		}
	}
	return false
}

func (a *App) notchBots() []notch.Bot {
	jobs := a.ListBotJobs()
	list := a.ListBots()
	out := make([]notch.Bot, 0, len(list))
	for _, b := range list {
		bot := notch.Bot{ID: b.ID, SessionID: b.SessionID, Name: b.Name, Color: b.Color}
		for _, j := range jobs {
			switch {
			case j.BotID != b.ID || !bots.LiveJob(j.Status):
			case a.waitsOnApproval(j.SessionID):
				bot.Waiting++
			default:
				bot.Running++
			}
		}
		out = append(out, bot)
	}
	return out
}

// waitsOnApproval reports whether a session is stopped on something only the
// user can settle. A question a worker asks goes to its bot instead.
func (a *App) waitsOnApproval(sessionID string) bool {
	return a.chat != nil && sessionID != "" && len(a.chat.Approvals(sessionID)) > 0
}

// --- Settings ---

// NotchSettings is what the settings page shows.
type NotchSettings struct {
	// Available is false on a Mac whose connected screens have no notch.
	Available bool `json:"available"`
	// Mode is always | notifications | off.
	Mode string `json:"mode"`
}

// GetNotchSettings reports the notch setting and whether there is a notch.
func (a *App) GetNotchSettings() NotchSettings {
	return NotchSettings{Available: len(notchDisplays()) > 0, Mode: a.notchMode()}
}

// SaveNotchMode sets how much the notch shows and applies it at once.
func (a *App) SaveNotchMode(mode string) error {
	mode = config.NormalizeNotchMode(mode)
	if a.store == nil {
		return nil
	}
	err := a.store.Update(func(cfg *config.AppConfig) {
		if mode == config.DefaultNotchMode {
			mode = ""
		}
		cfg.NotchMode = mode
	})
	if err != nil {
		return err
	}
	a.syncNotch()
	return nil
}

// PreviewNotch shows a sample approval in the notch, Qterm in front or not.
func (a *App) PreviewNotch() {
	if a.notch == nil {
		return
	}
	n := a.noticeFor(announcement{
		tag: "preview", kind: notch.KindApproval, sessionID: a.focusedSessionID, body: "Run: pnpm test",
		approval: &chat.Approval{ToolName: "Bash", Title: "Run: pnpm test", Input: map[string]any{"command": "pnpm test"}},
	})
	name := n.Name
	if name == "" {
		name = "The agent"
	}
	n.Title = name + " needs your approval"
	for i := range n.Actions {
		n.Actions[i].Run = nil
	}
	n.Force, n.Transient = true, true
	a.notch.Show(n)
}

// --- The notch's page ---

// GetNotchSnapshot is what a display's notch should be showing.
func (a *App) GetNotchSnapshot(displayID uint32) *notch.Snapshot {
	if a.notch == nil {
		return nil
	}
	s, ok := a.notch.Snapshot(displayID)
	if !ok {
		return nil
	}
	return &s
}

// ReportNotchSize says how much of its window the page draws on, so clicks
// beside it reach what is underneath.
func (a *App) ReportNotchSize(displayID uint32, size notch.Size) {
	if a.notch != nil {
		a.notch.Drawn(displayID, size)
	}
}

// SetNotchReply follows the reply box: closed, held or typing.
func (a *App) SetNotchReply(displayID uint32, state notch.ReplyState) {
	if a.notch != nil {
		a.notch.SetReply(displayID, state)
	}
}

// DismissNotchAlert closes an alert.
func (a *App) DismissNotchAlert(alertID string) {
	if a.notch != nil {
		a.notch.Dismiss(alertID)
	}
}

// OpenNotchAlert follows an alert to its session.
func (a *App) OpenNotchAlert(alertID string) {
	if a.notch != nil {
		a.notch.Open(alertID)
	}
}

// RunNotchAction presses one of an alert's buttons.
func (a *App) RunNotchAction(alertID, actionID string) {
	if a.notch != nil {
		a.notch.Act(alertID, actionID)
	}
}

// ReplyFromNotch sends what was typed under an alert to its agent.
func (a *App) ReplyFromNotch(alertID, text string) {
	if a.notch != nil {
		a.notch.Reply(alertID, text)
	}
}

// OpenFromNotch brings Qterm forward, on a session when given one.
func (a *App) OpenFromNotch(sessionID string) {
	if a.notch != nil {
		a.notch.Collapse()
	}
	a.focusSessionInApp(sessionID)
}

// NewSessionFromNotch opens Quick Entry.
func (a *App) NewSessionFromNotch() error {
	if a.notch != nil {
		a.notch.Collapse()
	}
	return a.ShowQuickEntry()
}
