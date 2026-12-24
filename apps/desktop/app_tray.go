package main

import (
	"fmt"
	"runtime"
	"sort"
	"strings"
	"sync"

	"qterm/internal/bots"
	"qterm/internal/config"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const maxTrayRows = 8

// trayKeepAwakeModes is the menu's Keep Awake choice, in order.
var trayKeepAwakeModes = []struct{ mode, label string }{
	{config.KeepAwakeOff, "Off"},
	{config.KeepAwakeAgents, "While agents work"},
	{config.KeepAwakeAlways, "Always"},
}

// AgentActivityRow is one session entry shown in the menu-bar icon.
type AgentActivityRow struct {
	SessionID string `json:"sessionId"`
	Name      string `json:"name"`
	Project   string `json:"project,omitempty"`
	Color     string `json:"color,omitempty"`
}

// AgentActivity groups live sessions by urgency: blocked on user, finished, or running.
type AgentActivity struct {
	Input   []AgentActivityRow `json:"input"`
	Done    []AgentActivityRow `json:"done"`
	Running []AgentActivityRow `json:"running"`
}

type appTray struct {
	mu      sync.Mutex
	tray    *application.SystemTray
	visible bool
}

func (a *App) initTray() {
	if a == nil || a.app == nil {
		return
	}
	if a.store != nil && !config.MenuBarIconEnabled(a.store.Get()) {
		return
	}
	tray := a.app.SystemTray.New()
	if tray == nil {
		return
	}
	tray.SetTooltip("Qterm")
	if len(appIcon) > 0 {
		tray.SetIcon(appIcon)
	}
	if runtime.GOOS == "darwin" {
		tray.SetIconPosition(application.NSImageLeading)
	}
	a.tray = &appTray{tray: tray, visible: true}
	a.refreshTrayMenu()
}

// syncTray shows or hides the menu-bar icon to match the persisted setting.
func (a *App) syncTray() {
	if a == nil || a.app == nil {
		return
	}
	wanted := true
	if a.store != nil {
		wanted = config.MenuBarIconEnabled(a.store.Get())
	}
	if wanted {
		if a.tray == nil {
			a.initTray()
			return
		}
		a.tray.mu.Lock()
		t := a.tray.tray
		wasVisible := a.tray.visible
		a.tray.visible = true
		a.tray.mu.Unlock()
		if t != nil && !wasVisible {
			t.Show()
		}
		a.refreshTrayMenu()
		return
	}
	if a.tray == nil {
		return
	}
	a.tray.mu.Lock()
	t := a.tray.tray
	a.tray.visible = false
	a.tray.mu.Unlock()
	if t != nil {
		t.Hide()
	}
}

func (a *App) traySessionAlive(sessionID string) bool {
	if sessionID == "" {
		return false
	}
	if a.pty != nil {
		_, ok := a.pty.Get(sessionID)
		return ok
	}
	return true
}

func (a *App) trayRowForSession(sessionID, fallbackName, fallbackProject, fallbackColor string) AgentActivityRow {
	name := strings.TrimSpace(fallbackName)
	projectName := strings.TrimSpace(fallbackProject)
	color := strings.TrimSpace(fallbackColor)
	if a.pty != nil {
		if s, ok := a.pty.Get(sessionID); ok {
			if strings.TrimSpace(s.Name) != "" {
				name = s.Name
			}
			if projectName == "" && s.ProjectID != "" && a.projects != nil {
				if p, pok := a.projects.Get(s.ProjectID); pok {
					projectName = p.Name
					if color == "" {
						color = p.Color
					}
				}
			}
		}
	}
	if name == "" {
		name = strings.TrimSpace(a.sessionDisplayName(sessionID))
	}
	// A bot's own conversation wears the bot's colour.
	if meta, ok := a.sessionMeta(sessionID); ok && meta.BotID != "" {
		for _, b := range a.store.Get().Bots {
			if b.ID == meta.BotID && strings.TrimSpace(b.Color) != "" {
				color = b.Color
				break
			}
		}
	}
	if name == "" {
		name = "Session"
	}
	return AgentActivityRow{
		SessionID: sessionID,
		Name:      name,
		Project:   projectName,
		Color:     color,
	}
}

// resolvedTrayActivity combines frontend-reported activity with live Go state
// (waiting notifications, hook status, and chat turns) so the menu-bar icon
// stays accurate regardless of which side observed the state change first.
func (a *App) resolvedTrayActivity() AgentActivity {
	a.activityMu.Lock()
	front := a.activity
	a.activityMu.Unlock()

	goWaiting := map[string]struct{}{}
	a.waitingMu.Lock()
	for id := range a.waiting {
		if a.traySessionAlive(id) {
			goWaiting[id] = struct{}{}
		}
	}
	a.waitingMu.Unlock()
	if a.status != nil {
		for _, id := range a.status.AwaitingSessionIDs() {
			if a.traySessionAlive(id) {
				goWaiting[id] = struct{}{}
			}
		}
	}

	goRunning := map[string]struct{}{}
	if a.chat != nil {
		for _, id := range a.chat.BusySessionIDs() {
			if a.traySessionAlive(id) {
				goRunning[id] = struct{}{}
			}
		}
	}
	if a.status != nil {
		for _, id := range a.status.WorkingSessionIDs() {
			if a.traySessionAlive(id) {
				goRunning[id] = struct{}{}
			}
		}
	}

	seen := map[string]struct{}{}
	var out AgentActivity

	// 1. Needs-input (highest urgency): frontend input + Go waiting/awaiting.
	for _, row := range front.Input {
		if !a.traySessionAlive(row.SessionID) {
			continue
		}
		if _, dup := seen[row.SessionID]; dup {
			continue
		}
		seen[row.SessionID] = struct{}{}
		out.Input = append(out.Input, a.trayRowForSession(row.SessionID, row.Name, row.Project, row.Color))
	}
	extraWaiting := make([]string, 0, len(goWaiting))
	for id := range goWaiting {
		if _, ok := seen[id]; !ok {
			extraWaiting = append(extraWaiting, id)
		}
	}
	sort.Strings(extraWaiting)
	for _, id := range extraWaiting {
		seen[id] = struct{}{}
		out.Input = append(out.Input, a.trayRowForSession(id, "", "", ""))
	}

	// 2. Done: frontend done sessions that are not currently working in Go.
	for _, row := range front.Done {
		if !a.traySessionAlive(row.SessionID) {
			continue
		}
		if _, dup := seen[row.SessionID]; dup {
			continue
		}
		if _, busy := goRunning[row.SessionID]; busy {
			continue
		}
		seen[row.SessionID] = struct{}{}
		out.Done = append(out.Done, a.trayRowForSession(row.SessionID, row.Name, row.Project, row.Color))
	}

	// 3. Running: frontend running + Go working/busy sessions.
	for _, row := range front.Running {
		if !a.traySessionAlive(row.SessionID) {
			continue
		}
		if _, dup := seen[row.SessionID]; dup {
			continue
		}
		seen[row.SessionID] = struct{}{}
		out.Running = append(out.Running, a.trayRowForSession(row.SessionID, row.Name, row.Project, row.Color))
	}
	extraRunning := make([]string, 0, len(goRunning))
	for id := range goRunning {
		if _, ok := seen[id]; !ok {
			extraRunning = append(extraRunning, id)
		}
	}
	sort.Strings(extraRunning)
	for _, id := range extraRunning {
		seen[id] = struct{}{}
		out.Running = append(out.Running, a.trayRowForSession(id, "", "", ""))
	}

	return out
}

func traySummary(act AgentActivity) string {
	var parts []string
	if n := len(act.Input); n > 0 {
		parts = append(parts, fmt.Sprintf("%d waiting on you", n))
	}
	if n := len(act.Done); n > 0 {
		parts = append(parts, fmt.Sprintf("%d done", n))
	}
	if n := len(act.Running); n > 0 {
		parts = append(parts, fmt.Sprintf("%d running", n))
	}
	return strings.Join(parts, " · ")
}

func trayBadgeLabel(act AgentActivity) string {
	if n := len(act.Input); n > 0 {
		return fmt.Sprintf(" %d", n)
	}
	return ""
}

func formatTrayRowLabel(row AgentActivityRow) string {
	name := strings.TrimSpace(row.Name)
	if name == "" {
		name = "Session"
	}
	project := strings.TrimSpace(row.Project)
	if project == "" {
		return name
	}
	return name + " · " + project
}

func pluralCount(count int, one, many string) string {
	if count == 1 {
		return fmt.Sprintf("1 %s", one)
	}
	return fmt.Sprintf("%d %s", count, many)
}

func (a *App) buildTrayMenu(act AgentActivity) *application.Menu {
	menu := a.app.NewMenu()

	summary := traySummary(act)
	header := summary
	if header == "" {
		header = "All quiet"
	}
	menu.Add(header).SetEnabled(false)
	menu.AddSeparator()

	addedSection := false
	addSection := func(title string, rows []AgentActivityRow) {
		if len(rows) == 0 {
			return
		}
		if addedSection {
			menu.AddSeparator()
		}
		addedSection = true
		menu.AddSectionHeader(title)
		shown := rows
		if len(shown) > maxTrayRows {
			shown = shown[:maxTrayRows]
		}
		for _, row := range shown {
			sid := row.SessionID
			item := menu.Add(formatTrayRowLabel(row)).OnClick(func(_ *application.Context) {
				a.focusSessionInApp(sid)
			})
			if dot := trayDot(row.Color); dot != nil {
				item.SetBitmap(dot)
			}
		}
		if rem := len(rows) - len(shown); rem > 0 {
			menu.Add(fmt.Sprintf("%d more in Qterm", rem)).OnClick(func(_ *application.Context) {
				a.revealWindow()
			})
		}
	}

	addSection("Needs you", act.Input)
	addSection("Done", act.Done)
	addSection("Running", act.Running)

	if a.store != nil {
		botList := a.ListBots()
		if len(botList) > 0 {
			if addedSection {
				menu.AddSeparator()
			}
			addedSection = true
			menu.AddSectionHeader("Bots")
			jobs := a.ListBotJobs()
			for _, b := range botList {
				live := 0
				waiting := 0
				for _, j := range jobs {
					if j.BotID != b.ID || !bots.LiveJob(j.Status) {
						continue
					}
					live++
					if j.Status == bots.JobNeedsYou {
						waiting++
					}
				}
				label := b.Name
				switch {
				case waiting > 0:
					label = fmt.Sprintf("%s · %s waiting on you", b.Name, pluralCount(waiting, "job", "jobs"))
				case live > 0:
					label = fmt.Sprintf("%s · %s running", b.Name, pluralCount(live, "job", "jobs"))
				case strings.TrimSpace(b.Purpose) != "":
					label = fmt.Sprintf("%s · %s", b.Name, strings.TrimSpace(b.Purpose))
				}
				sid := b.SessionID
				item := menu.Add(label).OnClick(func(_ *application.Context) {
					if sid != "" {
						a.focusSessionInApp(sid)
					} else {
						a.revealWindow()
					}
				})
				if dot := trayDot(b.Color); dot != nil {
					item.SetBitmap(dot)
				}
			}
		}
	}

	if addedSection {
		menu.AddSeparator()
	}

	menu.Add("Quick Entry").OnClick(func(_ *application.Context) {
		a.toggleQuickEntry()
	})
	menu.Add("Open Qterm").OnClick(func(_ *application.Context) {
		a.revealWindow()
	})

	awake := menu.AddSubmenu("Keep Awake")
	current := a.keepAwakeMode()
	for _, opt := range trayKeepAwakeModes {
		mode := opt.mode
		awake.AddRadio(opt.label, current == mode).OnClick(func(_ *application.Context) {
			_, _ = a.SetKeepAwakeMode(mode)
		})
	}
	menu.AddSeparator()
	menu.Add("Quit Qterm").OnClick(func(_ *application.Context) {
		a.app.Quit()
	})
	return menu
}

func (a *App) refreshTrayMenu() {
	if a != nil {
		a.notchFeed.changed()
	}
	if a == nil || a.app == nil || a.tray == nil {
		return
	}
	act := a.resolvedTrayActivity()
	summary := traySummary(act)
	tooltip := "Qterm"
	if summary != "" {
		tooltip = "Qterm: " + summary
	}
	badge := trayBadgeLabel(act)
	menu := a.buildTrayMenu(act)

	a.tray.mu.Lock()
	t := a.tray.tray
	visible := a.tray.visible
	a.tray.mu.Unlock()
	if t == nil || !visible {
		return
	}
	t.SetLabel(badge)
	t.SetTooltip(tooltip)
	t.SetMenu(menu)
}

// SetAgentActivity records live session activity from the renderer and updates
// the menu-bar icon and menu.
func (a *App) SetAgentActivity(activity AgentActivity) {
	if a == nil {
		return
	}
	cp := AgentActivity{
		Input:   append([]AgentActivityRow(nil), activity.Input...),
		Done:    append([]AgentActivityRow(nil), activity.Done...),
		Running: append([]AgentActivityRow(nil), activity.Running...),
	}
	a.activityMu.Lock()
	a.activity = cp
	a.activityMu.Unlock()
	a.refreshTrayMenu()
}

// SaveMenuBarIcon persists whether the menu-bar icon is shown and syncs it immediately.
func (a *App) SaveMenuBarIcon(enabled bool) error {
	if a == nil || a.store == nil {
		return nil
	}
	err := a.store.Update(func(cfg *config.AppConfig) {
		cfg.MenuBarIcon = boolPtr(enabled)
	})
	a.syncTray()
	return err
}

// RefreshTrayMenu rebuilds the tray menu (exposed for the frontend after activity changes).
func (a *App) RefreshTrayMenu() {
	a.refreshTrayMenu()
}

func (a *App) destroyTray() {
	if a == nil || a.tray == nil {
		return
	}
	a.tray.mu.Lock()
	t := a.tray.tray
	a.tray.tray = nil
	a.tray.visible = false
	a.tray.mu.Unlock()
	if t != nil {
		t.Destroy()
	}
}
