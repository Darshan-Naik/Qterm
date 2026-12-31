package main

import (
	"fmt"
	"qterm/internal/activity"
	"qterm/internal/agentcli"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/notch"
	"qterm/internal/notify"
	"qterm/internal/orchestrators"
	"qterm/internal/osc133"
	"qterm/internal/oscnotify"
	"qterm/internal/schedules"
	"strings"
	"time"
)

func (a *App) initNotify() {
	a.poster = notify.New()
	a.poster.SetOnActivate(func(sessionID string) {
		a.focusSessionInApp(sessionID)
	})
	a.poster.SetOnAnswer(a.answerFromAfar)
	a.poster.SetOnActiveChange(func() {
		a.refreshBadge()
		a.onFocusChange()
	})
	a.poster.RequestAuth()
}

func (a *App) initShellTracker() {
	a.shells = osc133.NewTracker(func(sessionID string, res osc133.Result) {
		a.installerFinished(sessionID)
		a.mcpSignInFinished(sessionID, res.ExitCode, false)
		a.noteCommandFinished(sessionID)
		a.maybeNotifyCommand(sessionID, res)
	})
	a.shells.OnRunning(func(sessionID string, running bool) {
		a.emit("session:command", map[string]any{"sessionId": sessionID, "running": running})
	})
	a.oscNotes = oscnotify.NewTracker(func(sessionID string, ev oscnotify.Event) {
		a.onOSCNotify(sessionID, ev)
	})
}

func (a *App) onOSCNotify(sessionID string, ev oscnotify.Event) {
	title := strings.TrimSpace(ev.Title)
	body := strings.TrimSpace(ev.Body)
	if body == "" {
		return
	}
	a.noteAttention(sessionID, title, body)
	a.notifyKind(notify.KindNeedsInput, sessionID, titleOr(title, "needs input"), body)
}

func titleOr(title, fallback string) string {
	if strings.TrimSpace(title) != "" {
		return title
	}
	return fallback
}

func (a *App) emitHookIntent(intent agentcli.Intent) {
	if a.app != nil {
		a.emit("hook:intent", intent)
	}
	a.forwardAgentEventToAppext(intent)
}

func (a *App) maybeNotifyCommand(sessionID string, res osc133.Result) {
	if a.store == nil || !config.NotifyCommandEnabled(a.store.Get()) {
		return
	}
	min := config.ClampNotifyCommandMinSec(a.store.Get().NotifyCommandMinSec)
	if !notify.CommandLongEnough(res.Duration, min) {
		return
	}
	secs := int(res.Duration.Round(time.Second) / time.Second)
	body := fmt.Sprintf("Ran for %d seconds.", secs)
	if res.ExitCode > 0 {
		body = fmt.Sprintf("Exited %d after %d seconds.", res.ExitCode, secs)
	}
	a.notifyNews(sessionNews{
		kind: notify.KindCommandDone, sessionID: sessionID, suffix: "command finished", body: body,
		failed: res.ExitCode > 0,
	})
}

// sessionNews is something that happened in a session.
type sessionNews struct {
	kind      notify.Kind
	sessionID string
	// suffix follows the session's name in the title.
	suffix string
	body   string
	// tag replaces the usual one, for news that isn't the session's own.
	tag string
	// approval is what the agent is stopped on until the user answers.
	approval *chat.Approval
	failed   bool
	// silent: a reminder, not news.
	silent bool
	// noReply: answered in the session rather than in a text reply box.
	noReply bool
}

// alertKind is how the notch shows it.
func (n sessionNews) alertKind() notch.Kind {
	switch {
	case n.failed:
		return notch.KindError
	case n.approval != nil:
		return notch.KindApproval
	case n.kind == notify.KindNeedsInput:
		return notch.KindInput
	case n.kind == notify.KindTaskComplete:
		return notch.KindDone
	default:
		return notch.KindInfo
	}
}

func (a *App) notifyKind(kind notify.Kind, sessionID, titleSuffix, body string) {
	a.notifyNews(sessionNews{kind: kind, sessionID: sessionID, suffix: titleSuffix, body: body})
}

// notifyNews tells the user what happened in a session, unless they are
// looking at it, turned that off, or it isn't theirs to hear.
func (a *App) notifyNews(n sessionNews) {
	if a.poster == nil || a.store == nil {
		return
	}
	// Only an approval is the user's to settle whoever the session answers to.
	if rule := a.notifyRuleFor(n.sessionID); n.approval == nil &&
		(rule == notifyNothing || (rule == notifyBlocks && n.kind == notify.KindTaskComplete)) {
		return
	}
	tag := n.tag
	if tag == "" {
		tag = notificationTag(n.kind, n.sessionID)
	}
	cfg := a.store.Get()
	enabled := config.NotifyAgentEnabled(cfg)
	if n.kind == notify.KindCommandDone {
		enabled = config.NotifyCommandEnabled(cfg)
	}
	var last time.Time
	if n.kind == notify.KindNeedsInput {
		a.waitingMu.Lock()
		last = a.lastNeeds[needsKey(n)]
		a.waitingMu.Unlock()
	}
	if !notify.Should(notify.Decision{
		Kind:      n.kind,
		SessionID: n.sessionID,
		AppActive: a.appIsFront(),
		FocusedID: a.focusedSession(),
		Enabled:   enabled,
		LastSent:  last,
		Now:       time.Now(),
	}) {
		return
	}
	a.announce(announcement{
		tag:       tag,
		kind:      n.alertKind(),
		title:     strings.TrimSpace(a.sessionNotifyName(n.sessionID) + " " + n.suffix),
		body:      n.body,
		sessionID: n.sessionID,
		approval:  n.approval,
		silent:    n.silent,
		// Waiting or done, words answer it. An approval, permission prompt,
		// browser step, or finished command has no plain text reply box.
		reply: !n.noReply && n.kind != notify.KindCommandDone && n.approval == nil,
	})
	if n.kind == notify.KindNeedsInput {
		a.waitingMu.Lock()
		if a.lastNeeds == nil {
			a.lastNeeds = map[string]time.Time{}
		}
		a.lastNeeds[needsKey(n)] = time.Now()
		a.waitingMu.Unlock()
	}
}

// needsKey is what the gap between needs-input banners is counted by.
func needsKey(n sessionNews) string {
	if n.tag != "" {
		return n.tag
	}
	return n.sessionID
}

func notificationTag(kind notify.Kind, sessionID string) string {
	return fmt.Sprintf("%s-%s", kind, sessionID)
}

// clearApprovalBanner takes down an answered approval's banner, and lets
// the next approval banner straight away rather than after the repeat gap.
func (a *App) clearApprovalBanner(sessionID string) {
	if a == nil || a.poster == nil || sessionID == "" {
		return
	}
	a.withdraw(notificationTag(notify.KindNeedsInput, sessionID))
	a.forgetNeedsBanner(sessionID)
}

// forgetNeedsBanner lets the next needs-input banner through straight away:
// what the last one was about is settled.
func (a *App) forgetNeedsBanner(sessionID string) {
	a.waitingMu.Lock()
	delete(a.lastNeeds, sessionID)
	a.waitingMu.Unlock()
}

// seenSessionNotifications takes down what the user has read by looking at
// the session. An approval stays in the notch until it is answered.
func (a *App) seenSessionNotifications(sessionID string) {
	if a == nil || sessionID == "" {
		return
	}
	a.removeSessionBanners(sessionID)
	if a.notch != nil {
		a.notch.Seen(sessionID)
	}
}

func (a *App) clearSessionNotifications(sessionID string) {
	if a == nil || sessionID == "" {
		return
	}
	a.removeSessionBanners(sessionID)
	if a.notch != nil {
		a.notch.Forget(sessionID)
	}
}

func (a *App) removeSessionBanners(sessionID string) {
	if a == nil || a.poster == nil || sessionID == "" {
		return
	}
	a.poster.Remove(
		notificationTag(notify.KindNeedsInput, sessionID),
		notificationTag(notify.KindTaskComplete, sessionID),
		notificationTag(notify.KindCommandDone, sessionID),
		"control-"+sessionID,
		"mcp-"+sessionID,
	)
}

func (a *App) sessionNotifyName(id string) string {
	if a.pty != nil {
		if s, ok := a.pty.Get(id); ok && strings.TrimSpace(s.Name) != "" {
			return s.Name
		}
	}
	if meta, ok := a.sessionMeta(id); ok && strings.TrimSpace(meta.Name) != "" {
		return meta.Name
	}
	return "Qterm"
}

// focusSessionInApp brings the main window forward and focuses the target
// session, or the orchestrator whose tab id this is.
func (a *App) focusSessionInApp(sessionID string) {
	a.revealWindow()
	if sessionID == "" || a.app == nil {
		return
	}
	if t, ok := a.orchestratorByTab(sessionID); ok {
		a.emit("app:open-orchestrator", map[string]any{"id": t.ID, "projectId": t.ProjectID})
		return
	}
	a.emit("app:focus-session", sessionID)
}

// noteAttention marks a pane as needing attention and updates sidebar notice text.
func (a *App) noteAttention(sessionID, title, body string) {
	if sessionID == "" {
		return
	}
	text := strings.TrimSpace(body)
	if text == "" {
		text = strings.TrimSpace(title)
	}
	if text == "" {
		text = "needs attention"
	}
	a.activity.Apply(sessionID, activity.Event{Kind: activity.Attention, Notice: text})
}

// waitingSessions is every session that needs the user, the latest first.
func (a *App) waitingSessions() []activity.State {
	var out []activity.State
	for _, s := range a.activity.Snapshot() {
		if s.NeedsUser() {
			out = append(out, s)
		}
	}
	return out
}

func (a *App) listUnread() []map[string]any {
	waiting := a.waitingSessions()
	out := make([]map[string]any, 0, len(waiting))
	for _, s := range waiting {
		item := map[string]any{
			"sessionId": s.SessionID,
			"at":        time.UnixMilli(s.Since).UTC().Format(time.RFC3339Nano),
		}
		if s.Notice != "" {
			item["text"] = s.Notice
		}
		if name := a.sessionDisplayName(s.SessionID); name != "" {
			item["name"] = name
		}
		out = append(out, item)
	}
	return out
}

func (a *App) jumpUnread() string {
	list := a.listUnread()
	if len(list) == 0 {
		return ""
	}
	id, _ := list[0]["sessionId"].(string)
	return id
}

// refreshBadge puts how many sessions need the user on the Dock icon.
func (a *App) refreshBadge() {
	if a.poster == nil {
		return
	}
	waiting := a.waitingSessions()
	focused := false
	for _, s := range waiting {
		focusedID := a.focusedSession()
		focused = focused || (focusedID != "" && s.SessionID == focusedID)
	}
	a.poster.SetBadge(notify.BadgeCount(len(waiting), focused, a.appIsFront()))
}

// notifyRule is how loudly a session may speak to the user.
type notifyRule int

const (
	notifyEverything notifyRule = iota
	// notifyBlocks: only when it is stopped on them.
	notifyBlocks
	notifyNothing
)

// notifyRuleFor holds back the sessions somebody else answers for. What a bot
// has to itself reports to the bot and a hired member to its lead, so a banner each
// is noise nobody can act on. The lead has nobody above it: its questions
// reach the user, its routine turn ends don't, and the orchestrator says when it is
// done. A scheduled run is announced by its schedule.
func (a *App) notifyRuleFor(sessionID string) notifyRule {
	if _, kept := a.owners().Keeper(sessionID); kept {
		return notifyNothing
	}
	if a.store == nil {
		return notifyEverything
	}
	cfg := a.store.Get()
	live := func(orchestratorID string) bool {
		for _, t := range cfg.Orchestrators {
			if t.ID == orchestratorID {
				return !orchestratorEnded(t.Status) && t.Status != orchestrators.StatusArchived
			}
		}
		return false
	}
	for _, t := range cfg.Orchestrators {
		if t.LeadSessionID == sessionID && live(t.ID) {
			return notifyBlocks
		}
	}
	for _, m := range cfg.OrchestratorMembers {
		if m.SessionID == sessionID && live(m.OrchestratorID) {
			if isLeadSeat(m) {
				return notifyBlocks
			}
			return notifyNothing
		}
	}
	if run, ok := a.scheduleRunIn(sessionID); ok && run.Status == schedules.StatusRunning {
		return notifyBlocks
	}
	return notifyEverything
}

func (a *App) appIsFront() bool {
	if a.poster == nil {
		return false
	}
	a.windowMu.Lock()
	hidden := a.windowHidden
	a.windowMu.Unlock()
	return a.poster.AppActive() && !hidden
}

func (a *App) markMainVisible() {
	a.windowMu.Lock()
	a.windowHidden = false
	a.hideAfterFullscreen = false
	a.windowMu.Unlock()
	a.refreshBadge()
}

func (a *App) markMainHidden() {
	a.windowMu.Lock()
	a.windowHidden = true
	a.windowMu.Unlock()
	a.refreshBadge()
}

func (a *App) hideMainWindow() {
	w, ok := a.mainWindow()
	if !ok {
		return
	}
	a.windowMu.Lock()
	a.windowHidden = true
	if w.IsFullscreen() {
		// Leaving fullscreen before hiding avoids leaving an empty black Space on macOS.
		a.hideAfterFullscreen = true
		a.windowMu.Unlock()
		w.UnFullscreen()
		a.refreshBadge()
		return
	}
	a.hideAfterFullscreen = false
	a.windowMu.Unlock()
	w.Hide()
	a.refreshBadge()
}

func (a *App) onMainWindowExitedFullscreen() {
	a.windowMu.Lock()
	shouldHide := a.hideAfterFullscreen && !a.shuttingDown
	a.hideAfterFullscreen = false
	a.windowMu.Unlock()
	if !shouldHide {
		return
	}
	if w, ok := a.mainWindow(); ok {
		w.Hide()
	}
	a.refreshBadge()
}

func (a *App) revealWindow() {
	w, ok := a.mainWindow()
	if !ok {
		return
	}
	a.windowMu.Lock()
	a.windowHidden = false
	a.hideAfterFullscreen = false
	a.windowMu.Unlock()
	if a.poster != nil {
		a.poster.BringToFront()
	}
	w.Show()
	w.UnMinimise()
	w.Focus()
	a.refreshBadge()
}

func (a *App) toggleWindow() {
	w, ok := a.mainWindow()
	if !ok {
		return
	}
	if a.poster != nil && !a.poster.AppActive() {
		a.revealWindow()
		return
	}
	a.windowMu.Lock()
	hidden := a.windowHidden
	a.windowMu.Unlock()
	if hidden || w.IsMinimised() {
		a.revealWindow()
		return
	}
	a.windowMu.Lock()
	a.windowHidden = true
	a.windowMu.Unlock()
	w.Hide()
	a.refreshBadge()
}

// SaveNotifyPrefs persists agent/command notification toggles.
func (a *App) SaveNotifyPrefs(agent, command bool, minSec int) error {
	minSec = config.ClampNotifyCommandMinSec(minSec)
	return a.updateSetting(func(cfg *config.AppConfig) {
		cfg.NotifyAgent = boolPtr(agent)
		cfg.NotifyCommand = boolPtr(command)
		cfg.NotifyCommandMinSec = minSec
	})
}

func boolPtr(v bool) *bool { return &v }

// CopyLastCommandOutput copies the last OSC 133 command output to the clipboard.
func (a *App) CopyLastCommandOutput(id string) (string, error) {
	if a.shells == nil {
		return "", fmt.Errorf("no command output yet")
	}
	res, ok := a.shells.Last(id)
	if !ok || strings.TrimSpace(res.Output) == "" {
		return "", fmt.Errorf("no command output yet")
	}
	if a.app != nil {
		a.app.Clipboard.SetText(res.Output)
	}
	return res.Output, nil
}
