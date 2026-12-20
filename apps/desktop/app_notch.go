package main

import (
	"fmt"
	"math"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"qterm/internal/appwin"
	"qterm/internal/bots"
	"qterm/internal/config"
	"qterm/internal/notch"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// The notch overlay: live agent status and interactive alerts drawn around
// the MacBook camera notch, one transparent window per notched display.
// The window ignores the mouse everywhere but the drawn island; a cursor
// poll here (only while a window lives) turns clicks on and opens the hub
// on hover, across apps, Spaces and fullscreen, with no Accessibility grant.
// None of this touches the PTY path: it moves on activity changes,
// notifications and the cursor.

const (
	notchWindowWidth  = 460
	notchWindowHeight = 360
	// Cursor poll cadence while any notch window lives.
	notchHitPoll = 50 * time.Millisecond
	// Hover intent, so sweeping across the menu bar never pops the hub open.
	notchHoverOpenDelay = 130 * time.Millisecond
	// Grace after the cursor leaves the open hub.
	notchHoverCloseDelay = 220 * time.Millisecond
	// Cushions around the drawn island, in points.
	notchExpandedCushion = 16
	notchAlertCushion    = 10
	notchTriggerCushion  = 4
	// An alert the user hovered goes this long after they leave it.
	notchAlertAfterHover = 1800 * time.Millisecond
	// Snapshot pushes within this window coalesce into one.
	notchPushSettle = 32 * time.Millisecond
	// Display changes arrive in bursts; resync once they settle.
	notchScreenSettle = 300 * time.Millisecond
	// The island never sits lower than this below the top edge.
	notchMaxTopOffset = 40
	// notchSnapshotEvent + display id carries one display's snapshot.
	notchSnapshotEvent = "notch:snapshot:"
)

// NotchDisplay is the notch geometry the overlay lays out around.
type NotchDisplay struct {
	DisplayID     uint32  `json:"displayId"`
	HasNotch      bool    `json:"hasNotch"`
	NotchWidth    float64 `json:"notchWidth"`
	NotchHeight   float64 `json:"notchHeight"`
	MenuBarHeight float64 `json:"menuBarHeight"`
}

// NotchAlertAction is one button on a notch alert.
type NotchAlertAction struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	// Tone is primary, danger or neutral.
	Tone string `json:"tone"`
}

// NotchAlert is a notification shown in the notch.
type NotchAlert struct {
	ID string `json:"id"`
	// Tag groups updates to one thing: a newer alert replaces an older one.
	Tag string `json:"tag,omitempty"`
	// Kind is approval, input, done, info or error.
	Kind             string             `json:"kind"`
	Title            string             `json:"title"`
	Body             string             `json:"body,omitempty"`
	Project          string             `json:"project,omitempty"`
	Color            string             `json:"color,omitempty"`
	SessionID        string             `json:"sessionId,omitempty"`
	Actions          []NotchAlertAction `json:"actions"`
	HasReply         bool               `json:"hasReply"`
	ReplyPlaceholder string             `json:"replyPlaceholder,omitempty"`
	CreatedAt        int64              `json:"createdAt"`
	// DurationMs is how long the alert stays; zero stays until answered.
	DurationMs int64 `json:"durationMs"`
}

// NotchBot is one bot in the hub, with its live jobs.
type NotchBot struct {
	ID        string `json:"id"`
	SessionID string `json:"sessionId"`
	Name      string `json:"name"`
	Color     string `json:"color,omitempty"`
	Running   int    `json:"running"`
	Waiting   int    `json:"waiting"`
}

// NotchSnapshot is everything one display's notch window draws.
type NotchSnapshot struct {
	Display NotchDisplay `json:"display"`
	// Mode is always or notifications.
	Mode     string `json:"mode"`
	Expanded bool   `json:"expanded"`
	// Alert is the alert blooming out of the notch right now.
	Alert *NotchAlert `json:"alert"`
	// PendingAlerts are unanswered approvals, still reachable in the hub.
	PendingAlerts []NotchAlert  `json:"pendingAlerts"`
	Activity      AgentActivity `json:"activity"`
	Bots          []NotchBot    `json:"bots"`
}

// NotchSettings is the notch row in Settings.
type NotchSettings struct {
	// Available is false on a Mac without a notched display.
	Available bool   `json:"available"`
	Mode      string `json:"mode"`
}

type notchSlot struct {
	screen   notch.Screen
	win      application.Window
	rect     notch.Rect
	foot     notch.Footprint
	expanded bool
	typing   bool
	ignoring bool
	holding  bool
	hoverIn  time.Time
	hoverOut time.Time
}

type notchEntry struct {
	alert   NotchAlert
	onClick func()
	actions map[string]func()
	reply   func(string)
	// keepPending keeps an unanswered approval in the hub after its toast goes.
	keepPending bool
	// forced shows even with the main window in front (the Settings preview).
	forced bool
}

type notchMouseOp struct {
	win    application.Window
	ignore bool
}

type notchState struct {
	mu          sync.Mutex
	mode        string
	slots       map[uint32]*notchSlot
	entries     map[string]*notchEntry
	order       []string
	active      string
	seq         uint64
	alertGen    uint64
	alertTimer  *time.Timer
	pollStop    chan struct{}
	pushTimer   *time.Timer
	screenTimer *time.Timer
	inputCount  int
}

func (a *App) notchModeSetting() string {
	if runtime.GOOS != "darwin" || a == nil || a.store == nil {
		return config.NotchOff
	}
	return config.NormalizeNotchMode(a.store.Get().NotchMode)
}

// startNotch follows display changes; windows open once the main window is up.
func (a *App) startNotch() {
	if runtime.GOOS != "darwin" || a == nil || a.app == nil {
		return
	}
	a.app.Event.OnApplicationEvent(events.Mac.ApplicationDidChangeScreenParameters, func(_ *application.ApplicationEvent) {
		a.scheduleNotchScreenSync()
	})
}

func (a *App) scheduleNotchScreenSync() {
	n := &a.notch
	n.mu.Lock()
	defer n.mu.Unlock()
	if n.screenTimer != nil {
		n.screenTimer.Stop()
	}
	n.screenTimer = time.AfterFunc(notchScreenSettle, a.syncNotch)
}

// syncNotch opens a window on every notched display while the notch is on,
// and closes the rest.
func (a *App) syncNotch() {
	if a == nil || a.windows == nil || a.app == nil || a.shuttingDown {
		return
	}
	mode := a.notchModeSetting()
	want := map[uint32]notch.Screen{}
	if mode != config.NotchOff {
		for _, s := range notch.Screens() {
			if s.HasNotch {
				want[s.ID] = s
			}
		}
	}
	n := &a.notch
	n.mu.Lock()
	n.mode = mode
	if n.slots == nil {
		n.slots = map[uint32]*notchSlot{}
	}
	var drop []application.Window
	for id, slot := range n.slots {
		if _, ok := want[id]; !ok {
			drop = append(drop, slot.win)
			delete(n.slots, id)
		}
	}
	var create []notch.Screen
	var repin []*notchSlot
	for id, s := range want {
		if slot, ok := n.slots[id]; ok {
			slot.screen = s
			slot.rect = notch.WindowRect(s, notchWindowWidth, notchWindowHeight)
			repin = append(repin, slot)
			continue
		}
		create = append(create, s)
	}
	n.mu.Unlock()

	for _, w := range drop {
		w.Close()
	}
	for _, slot := range repin {
		notch.Pin(slot.win.NativeWindow(), slot.rect)
	}
	for _, s := range create {
		a.openNotchWindow(s)
	}
	n.mu.Lock()
	if len(n.slots) == 0 {
		n.clearAlertTimerLocked()
		n.entries = nil
		n.order = nil
		n.active = ""
	}
	a.ensureNotchPollLocked()
	n.mu.Unlock()
	a.pushNotch()
}

func (a *App) openNotchWindow(s notch.Screen) {
	name := appwin.Notch(s.ID)
	rect := notch.WindowRect(s, notchWindowWidth, notchWindowHeight)
	w, err := a.windows.Ensure(application.WebviewWindowOptions{
		Name:              name,
		Title:             "Notch",
		Width:             notchWindowWidth,
		Height:            notchWindowHeight,
		Frameless:         true,
		AlwaysOnTop:       true,
		DisableResize:     true,
		IgnoreMouseEvents: true,
		BackgroundType:    application.BackgroundTypeTransparent,
		BackgroundColour:  application.NewRGBA(0, 0, 0, 0),
		URL:               "/?window=notch&display=" + strconv.FormatUint(uint64(s.ID), 10),
		Hidden:            true,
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
			WindowLevel: application.MacWindowLevelPopUpMenu,
			CollectionBehavior: application.MacWindowCollectionBehaviorCanJoinAllSpaces |
				application.MacWindowCollectionBehaviorFullScreenAuxiliary |
				application.MacWindowCollectionBehaviorStationary |
				application.MacWindowCollectionBehaviorIgnoresCycle,
		},
		Windows: application.WindowsWindow{
			HiddenOnTaskbar: true,
		},
	})
	if err != nil || w == nil {
		return
	}
	slot := &notchSlot{screen: s, win: w, rect: rect, ignoring: true}
	n := &a.notch
	n.mu.Lock()
	n.slots[s.ID] = slot
	n.mu.Unlock()

	// Showing a window lets AppKit nudge it under the menu bar; pin it back.
	w.OnWindowEvent(events.Common.WindowShow, func(_ *application.WindowEvent) {
		makeOverlayWindowTransparent(w.NativeWindow())
		n.mu.Lock()
		r := slot.rect
		n.mu.Unlock()
		notch.Pin(w.NativeWindow(), r)
	})
	w.OnWindowEvent(events.Common.WindowClosing, func(_ *application.WindowEvent) {
		n.mu.Lock()
		if cur, ok := n.slots[s.ID]; ok && cur == slot {
			delete(n.slots, s.ID)
			a.ensureNotchPollLocked()
		}
		n.mu.Unlock()
	})
	w.Show()
	makeOverlayWindowTransparent(w.NativeWindow())
	notch.Pin(w.NativeWindow(), rect)
}

// stopNotch closes every notch window and stops its timers.
func (a *App) stopNotch() {
	n := &a.notch
	n.mu.Lock()
	n.clearAlertTimerLocked()
	if n.pushTimer != nil {
		n.pushTimer.Stop()
		n.pushTimer = nil
	}
	if n.screenTimer != nil {
		n.screenTimer.Stop()
		n.screenTimer = nil
	}
	wins := make([]application.Window, 0, len(n.slots))
	for id, slot := range n.slots {
		wins = append(wins, slot.win)
		delete(n.slots, id)
	}
	a.ensureNotchPollLocked()
	n.entries = nil
	n.order = nil
	n.active = ""
	n.mu.Unlock()
	for _, w := range wins {
		w.Close()
	}
}

// pushNotch sends every notch window a fresh snapshot, coalescing bursts.
func (a *App) pushNotch() {
	if a == nil {
		return
	}
	n := &a.notch
	n.mu.Lock()
	defer n.mu.Unlock()
	if len(n.slots) == 0 || n.pushTimer != nil {
		return
	}
	n.pushTimer = time.AfterFunc(notchPushSettle, a.flushNotch)
}

func (a *App) flushNotch() {
	act := normalizedActivity(a.resolvedTrayActivity())
	botRows := a.notchBots()
	front := a.mainInFront()
	type out struct {
		name string
		snap NotchSnapshot
	}
	n := &a.notch
	n.mu.Lock()
	n.pushTimer = nil
	n.inputCount = len(act.Input)
	outs := make([]out, 0, len(n.slots))
	for id, slot := range n.slots {
		outs = append(outs, out{
			name: notchSnapshotEvent + strconv.FormatUint(uint64(id), 10),
			snap: n.snapshotLocked(slot, act, botRows, front),
		})
	}
	n.mu.Unlock()
	for _, o := range outs {
		a.emit(o.name, o.snap)
	}
}

func normalizedActivity(act AgentActivity) AgentActivity {
	if act.Input == nil {
		act.Input = []AgentActivityRow{}
	}
	if act.Done == nil {
		act.Done = []AgentActivityRow{}
	}
	if act.Running == nil {
		act.Running = []AgentActivityRow{}
	}
	return act
}

func (a *App) notchBots() []NotchBot {
	out := []NotchBot{}
	if a == nil || a.store == nil {
		return out
	}
	list := a.ListBots()
	if len(list) == 0 {
		return out
	}
	jobs := a.ListBotJobs()
	for _, b := range list {
		row := NotchBot{ID: b.ID, SessionID: b.SessionID, Name: b.Name, Color: strings.TrimSpace(b.Color)}
		for _, j := range jobs {
			if j.BotID != b.ID || !bots.LiveJob(j.Status) {
				continue
			}
			if j.Status == bots.JobNeedsYou {
				row.Waiting++
			} else {
				row.Running++
			}
		}
		out = append(out, row)
	}
	return out
}

func (n *notchState) snapshotLocked(slot *notchSlot, act AgentActivity, botRows []NotchBot, front bool) NotchSnapshot {
	mode := config.NotchAlways
	if n.mode == config.NotchNotifications {
		mode = config.NotchNotifications
	}
	snap := NotchSnapshot{
		Display: NotchDisplay{
			DisplayID:     slot.screen.ID,
			HasNotch:      slot.screen.HasNotch,
			NotchWidth:    slot.screen.NotchWidth,
			NotchHeight:   slot.screen.NotchHeight,
			MenuBarHeight: slot.screen.MenuBarHeight,
		},
		Mode:          mode,
		PendingAlerts: []NotchAlert{},
		Activity:      normalizedActivity(AgentActivity{}),
		Bots:          []NotchBot{},
	}
	active := n.entries[n.active]
	// With the main window in front the app already shows all of this, so
	// the notch stays dark; only the Settings preview gets through.
	if front && (active == nil || !active.forced) {
		return snap
	}
	snap.Expanded = slot.expanded
	if active != nil {
		alert := active.alert
		snap.Alert = &alert
	}
	for _, id := range n.order {
		if e := n.entries[id]; e != nil && e.keepPending {
			snap.PendingAlerts = append(snap.PendingAlerts, e.alert)
		}
	}
	snap.Activity = act
	snap.Bots = botRows
	return snap
}

func (n *notchState) slotLocked(displayID uint32) *notchSlot {
	return n.slots[displayID]
}

// ensureNotchPollLocked runs the cursor poll only while a notch window lives.
func (a *App) ensureNotchPollLocked() {
	n := &a.notch
	switch {
	case len(n.slots) > 0 && n.pollStop == nil:
		stop := make(chan struct{})
		n.pollStop = stop
		go a.runNotchPoll(stop)
	case len(n.slots) == 0 && n.pollStop != nil:
		close(n.pollStop)
		n.pollStop = nil
	}
}

func (a *App) runNotchPoll(stop chan struct{}) {
	t := time.NewTicker(notchHitPoll)
	defer t.Stop()
	for {
		select {
		case <-stop:
			return
		case <-t.C:
			a.pollNotch()
		}
	}
}

func (n *notchState) setIgnoringLocked(slot *notchSlot, ignore bool, ops []notchMouseOp) []notchMouseOp {
	if slot.ignoring == ignore {
		return ops
	}
	slot.ignoring = ignore
	return append(ops, notchMouseOp{win: slot.win, ignore: ignore})
}

func (n *notchState) collapseLocked(slot *notchSlot) {
	slot.typing = false
	slot.hoverIn = time.Time{}
	slot.hoverOut = time.Time{}
	slot.expanded = false
}

func (n *notchState) anyHoldingLocked() bool {
	for _, s := range n.slots {
		if s.holding || s.typing {
			return true
		}
	}
	return false
}

func (n *notchState) anyExpandedLocked() bool {
	for _, s := range n.slots {
		if s.expanded {
			return true
		}
	}
	return false
}

func (n *notchState) anyPendingLocked() bool {
	for _, e := range n.entries {
		if e.keepPending {
			return true
		}
	}
	return false
}

func applyNotchMouseOps(ops []notchMouseOp) {
	for _, op := range ops {
		if op.win != nil {
			op.win.SetIgnoreMouseEvents(op.ignore)
		}
	}
}

func (a *App) pollNotch() {
	x, y, ok := cursorScreenPoint()
	if !ok {
		return
	}
	cx, cy := float64(x), float64(y)
	front := a.mainInFront()
	now := time.Now()
	var ops []notchMouseOp
	push := false

	n := &a.notch
	n.mu.Lock()
	active := n.entries[n.active]
	alertsOnly := n.mode == config.NotchNotifications
	attention := n.inputCount > 0 || n.anyPendingLocked()
	for _, s := range n.slots {
		// Main window in front: the notch stays out of the way.
		if front && (active == nil || !active.forced) {
			s.hoverIn, s.hoverOut, s.holding = time.Time{}, time.Time{}, false
			ops = n.setIgnoringLocked(s, true, ops)
			if s.expanded {
				n.collapseLocked(s)
				push = true
			}
			continue
		}

		// The open hub stays while the cursor is in it or the user types;
		// in notifications mode it closes once nothing needs the user.
		if s.expanded {
			if alertsOnly && !attention && active == nil {
				n.collapseLocked(s)
				ops = n.setIgnoringLocked(s, true, ops)
				push = true
				continue
			}
			ops = n.setIgnoringLocked(s, false, ops)
			inside := s.typing || notch.IslandBox(s.rect, s.screen, s.foot, notchExpandedCushion).Contains(cx, cy)
			switch {
			case inside:
				s.hoverOut = time.Time{}
			case s.hoverOut.IsZero():
				s.hoverOut = now
			case now.Sub(s.hoverOut) >= notchHoverCloseDelay:
				n.collapseLocked(s)
				if active == nil {
					ops = n.setIgnoringLocked(s, true, ops)
				}
				push = true
			}
			continue
		}

		// An alert takes clicks where it is drawn, and holds its timer while
		// the cursor is on it.
		if active != nil {
			inside := s.typing || notch.IslandBox(s.rect, s.screen, s.foot, notchAlertCushion).Contains(cx, cy)
			ops = n.setIgnoringLocked(s, !inside, ops)
			if inside && !s.holding {
				s.holding = true
				n.clearAlertTimerLocked()
			} else if !inside && s.holding {
				s.holding = false
				if !n.anyHoldingLocked() {
					a.scheduleNotchDismissLocked(notchAlertAfterHover)
				}
			}
			continue
		}
		s.holding = false

		if alertsOnly && !attention {
			s.hoverIn = time.Time{}
			ops = n.setIgnoringLocked(s, true, ops)
			continue
		}

		// Resting: hover intent opens the hub in one step.
		if notch.IslandBox(s.rect, s.screen, s.foot, notchTriggerCushion).Contains(cx, cy) {
			if s.foot.Visible() {
				ops = n.setIgnoringLocked(s, false, ops)
			}
			if s.hoverIn.IsZero() {
				s.hoverIn = now
			} else if now.Sub(s.hoverIn) >= notchHoverOpenDelay {
				s.expanded = true
				s.hoverIn, s.hoverOut = time.Time{}, time.Time{}
				ops = n.setIgnoringLocked(s, false, ops)
				push = true
			}
		} else {
			s.hoverIn = time.Time{}
			ops = n.setIgnoringLocked(s, true, ops)
		}
	}
	n.mu.Unlock()
	applyNotchMouseOps(ops)
	if push {
		a.pushNotch()
	}
}

// onNotchFrontChange closes the hub when the main window comes forward.
func (a *App) onNotchFrontChange(front bool) {
	if a == nil {
		return
	}
	if front {
		var ops []notchMouseOp
		n := &a.notch
		n.mu.Lock()
		active := n.entries[n.active]
		for _, s := range n.slots {
			n.collapseLocked(s)
			s.holding = false
			if active == nil || !active.forced {
				ops = n.setIgnoringLocked(s, true, ops)
			}
		}
		n.mu.Unlock()
		applyNotchMouseOps(ops)
	}
	a.pushNotch()
}

// GetNotchSnapshot returns what a display's notch window draws, or nil when
// that display has no notch window.
func (a *App) GetNotchSnapshot(displayID uint32) *NotchSnapshot {
	if a == nil {
		return nil
	}
	n := &a.notch
	n.mu.Lock()
	has := n.slotLocked(displayID) != nil
	n.mu.Unlock()
	if !has {
		return nil
	}
	act := normalizedActivity(a.resolvedTrayActivity())
	botRows := a.notchBots()
	front := a.mainInFront()
	n.mu.Lock()
	defer n.mu.Unlock()
	slot := n.slotLocked(displayID)
	if slot == nil {
		return nil
	}
	snap := n.snapshotLocked(slot, act, botRows, front)
	return &snap
}

// ReportNotchBounds records the island's drawn size so clicks pass through
// everywhere else.
func (a *App) ReportNotchBounds(displayID uint32, width, height, topOffset float64) {
	clamp := func(v, max float64) float64 {
		if math.IsNaN(v) || v < 0 {
			return 0
		}
		if v > max {
			return max
		}
		return v
	}
	n := &a.notch
	n.mu.Lock()
	defer n.mu.Unlock()
	if slot := n.slotLocked(displayID); slot != nil {
		slot.foot = notch.Footprint{
			Width:     clamp(width, notchWindowWidth),
			Height:    clamp(height, notchWindowHeight),
			TopOffset: clamp(topOffset, notchMaxTopOffset),
		}
	}
}

// SetNotchTyping holds the overlay open while the user types a reply.
func (a *App) SetNotchTyping(displayID uint32, typing bool) {
	n := &a.notch
	n.mu.Lock()
	slot := n.slotLocked(displayID)
	if slot == nil {
		n.mu.Unlock()
		return
	}
	slot.typing = typing
	var ops []notchMouseOp
	if typing {
		ops = n.setIgnoringLocked(slot, false, ops)
		n.clearAlertTimerLocked()
	} else if n.active != "" && !n.anyHoldingLocked() {
		a.scheduleNotchDismissLocked(notchAlertAfterHover)
	}
	w := slot.win
	n.mu.Unlock()
	applyNotchMouseOps(ops)
	if typing && w != nil {
		w.Focus()
	}
}

// CollapseNotch closes a display's hub.
func (a *App) CollapseNotch(displayID uint32) {
	n := &a.notch
	n.mu.Lock()
	slot := n.slotLocked(displayID)
	if slot == nil || !slot.expanded {
		n.mu.Unlock()
		return
	}
	n.collapseLocked(slot)
	var ops []notchMouseOp
	if n.active == "" {
		ops = n.setIgnoringLocked(slot, true, ops)
	}
	n.mu.Unlock()
	applyNotchMouseOps(ops)
	a.pushNotch()
}

func (a *App) collapseAllNotch() {
	n := &a.notch
	n.mu.Lock()
	var ops []notchMouseOp
	for _, s := range n.slots {
		n.collapseLocked(s)
		if n.active == "" {
			ops = n.setIgnoringLocked(s, true, ops)
		}
	}
	n.mu.Unlock()
	applyNotchMouseOps(ops)
	a.pushNotch()
}

// OpenNotchTarget opens a session from the notch, or the app with none.
func (a *App) OpenNotchTarget(sessionID string) {
	a.collapseAllNotch()
	if strings.TrimSpace(sessionID) != "" {
		a.focusSessionInApp(sessionID)
		return
	}
	a.revealWindow()
}

// NotchNewSession opens Quick Entry from the hub.
func (a *App) NotchNewSession() {
	a.collapseAllNotch()
	_ = a.ShowQuickEntry()
}

// GetNotchSettings reports whether this Mac has a notch and the chosen mode.
func (a *App) GetNotchSettings() NotchSettings {
	return NotchSettings{
		Available: runtime.GOOS == "darwin" && notch.HasNotchedScreen(),
		Mode:      config.NormalizeNotchMode(a.storeNotchMode()),
	}
}

func (a *App) storeNotchMode() string {
	if a == nil || a.store == nil {
		return ""
	}
	return a.store.Get().NotchMode
}

// SaveNotchMode stores the notch mode (always, notifications or off) and
// opens or closes the notch windows to match.
func (a *App) SaveNotchMode(mode string) error {
	if a == nil || a.store == nil {
		return fmt.Errorf("app is not ready")
	}
	mode = config.NormalizeNotchMode(strings.TrimSpace(mode))
	err := a.store.Update(func(cfg *config.AppConfig) {
		if mode == config.DefaultNotchMode {
			cfg.NotchMode = ""
			return
		}
		cfg.NotchMode = mode
	})
	if err != nil {
		return err
	}
	a.syncNotch()
	return nil
}
