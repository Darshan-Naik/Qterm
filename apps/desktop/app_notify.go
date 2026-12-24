package main

import (
	"fmt"
	"qterm/internal/agentcli"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/notch"
	"qterm/internal/notify"
	"qterm/internal/osc133"
	"qterm/internal/oscnotify"
	"sort"
	"strings"
	"time"
)

func (a *App) initNotify() {
	a.poster = notify.New()
	a.waiting = map[string]struct{}{}
	a.waitingAt = map[string]time.Time{}
	a.attentionText = map[string]string{}
	a.lastNeeds = map[string]time.Time{}
	a.poster.SetOnActivate(func(sessionID string) {
		a.focusSessionInApp(sessionID)
	})
	a.poster.SetOnAnswer(func(sessionID, approvalID string, allow bool) {
		decision := "deny"
		if allow {
			decision = "allow"
		}
		_ = a.ChatRespondApproval(sessionID, approvalID, chat.ApprovalResponse{Decision: decision})
	})
	a.poster.SetOnActiveChange(func() {
		a.refreshBadge()
		a.syncNotchFront()
	})
	a.poster.RequestAuth()
}

func (a *App) initShellTracker() {
	a.shells = osc133.NewTracker(func(sessionID string, res osc133.Result) {
		a.installerFinished(sessionID)
		a.maybeNotifyCommand(sessionID, res)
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
	a.noteIntentActivity(intent)
	a.forwardAgentEventToAppext(intent)
	a.maybeNotifyAgent(intent)
}

func (a *App) maybeNotifyAgent(intent agentcli.Intent) {
	if intent.Type != agentcli.IntentAnimate {
		return
	}
	state, _ := intent.Payload["state"].(string)
	sid := intent.SessionID
	if sid == "" {
		return
	}
	// A chat announces its own turns and approvals, and knows more of them.
	announces := !a.chatRouted(sid)
	switch state {
	case "action_required":
		a.markWaiting(sid, true)
		msg := "An agent is waiting in this terminal."
		a.setAttentionText(sid, msg)
		if announces {
			a.notifyKind(notify.KindNeedsInput, sid, "needs input", msg)
		}
	case "task_complete":
		a.markWaiting(sid, false)
		a.clearAttentionText(sid)
		if announces {
			a.notifyKind(notify.KindTaskComplete, sid, "finished", "The agent finished a turn.")
		}
	default:
		// Tool use, search, edits, commands, and background work are not waiting.
		a.markWaiting(sid, false)
		if state == "none" {
			a.clearAttentionText(sid)
		}
	}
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
	// approval: the agent is stopped until the user approves something.
	approval bool
	// approvalID is set when a plain allow or deny answers it.
	approvalID string
	failed     bool
}

// alertKind is how the notch shows it.
func (n sessionNews) alertKind() notch.Kind {
	switch {
	case n.failed:
		return notch.KindError
	case n.approval:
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
	// A worker reports to its bot. Only an approval is the user's to settle.
	if _, _, isWorker := a.jobForSession(n.sessionID); isWorker && !n.approval {
		return
	}
	cfg := a.store.Get()
	enabled := config.NotifyAgentEnabled(cfg)
	if n.kind == notify.KindCommandDone {
		enabled = config.NotifyCommandEnabled(cfg)
	}
	var last time.Time
	if n.kind == notify.KindNeedsInput {
		a.waitingMu.Lock()
		last = a.lastNeeds[n.sessionID]
		a.waitingMu.Unlock()
	}
	if !notify.Should(notify.Decision{
		Kind:      n.kind,
		SessionID: n.sessionID,
		AppActive: a.appIsFront(),
		FocusedID: a.focusedSessionID,
		Enabled:   enabled,
		LastSent:  last,
		Now:       time.Now(),
	}) {
		return
	}
	a.announce(announcement{
		tag:        notificationTag(n.kind, n.sessionID),
		kind:       n.alertKind(),
		title:      strings.TrimSpace(a.sessionNotifyName(n.sessionID) + " " + n.suffix),
		body:       n.body,
		sessionID:  n.sessionID,
		approvalID: n.approvalID,
		reply:      n.kind == notify.KindTaskComplete,
	})
	if n.kind == notify.KindNeedsInput {
		a.waitingMu.Lock()
		a.lastNeeds[n.sessionID] = time.Now()
		a.waitingMu.Unlock()
	}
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

func (a *App) markWaiting(sessionID string, on bool) {
	a.waitingMu.Lock()
	if a.waiting == nil {
		a.waiting = map[string]struct{}{}
	}
	if a.waitingAt == nil {
		a.waitingAt = map[string]time.Time{}
	}
	if on {
		a.waiting[sessionID] = struct{}{}
		a.waitingAt[sessionID] = time.Now()
	} else {
		delete(a.waiting, sessionID)
		delete(a.waitingAt, sessionID)
		delete(a.lastNeeds, sessionID)
	}
	n, focusedWaiting := a.waitingSnapshotLocked()
	a.waitingMu.Unlock()
	if a.poster != nil {
		a.poster.SetBadge(notify.BadgeCount(n, focusedWaiting, a.appIsFront()))
	}
	a.refreshTrayMenu()
}

// focusSessionInApp brings the main window forward and focuses the target session.
func (a *App) focusSessionInApp(sessionID string) {
	a.revealWindow()
	if sessionID != "" && a.app != nil {
		a.emit("app:focus-session", sessionID)
	}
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
	a.markWaiting(sessionID, true)
	a.setAttentionText(sessionID, text)
	if a.app != nil {
		a.emit("hook:intent", agentcli.Intent{
			ID:        "notify-" + sessionID,
			HookID:    "notify",
			SessionID: sessionID,
			Type:      agentcli.IntentAnimate,
			Payload: map[string]any{
				"state": "action_required",
				"text":  text,
			},
		})
	}
}

func (a *App) setAttentionText(sessionID, text string) {
	a.waitingMu.Lock()
	if a.attentionText == nil {
		a.attentionText = map[string]string{}
	}
	a.attentionText[sessionID] = text
	a.waitingMu.Unlock()
	if a.app != nil {
		a.emit("session:notice", map[string]any{
			"sessionId": sessionID,
			"text":      text,
		})
	}
}

func (a *App) clearAttentionText(sessionID string) {
	a.waitingMu.Lock()
	delete(a.attentionText, sessionID)
	a.waitingMu.Unlock()
	if a.app != nil {
		a.emit("session:notice", map[string]any{
			"sessionId": sessionID,
			"text":      "",
		})
	}
}

func (a *App) listUnread() []map[string]any {
	a.waitingMu.Lock()
	defer a.waitingMu.Unlock()
	out := make([]map[string]any, 0, len(a.waiting))
	for id := range a.waiting {
		item := map[string]any{"sessionId": id}
		if t, ok := a.waitingAt[id]; ok {
			item["at"] = t.UTC().Format(time.RFC3339Nano)
		}
		if text := a.attentionText[id]; text != "" {
			item["text"] = text
		}
		if a.pty != nil {
			if s, ok := a.pty.Get(id); ok {
				item["name"] = s.Name
			}
		}
		out = append(out, item)
	}
	sort.Slice(out, func(i, j int) bool {
		ai, _ := out[i]["at"].(string)
		aj, _ := out[j]["at"].(string)
		return ai > aj
	})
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

func (a *App) refreshBadge() {
	a.waitingMu.Lock()
	n, focusedWaiting := a.waitingSnapshotLocked()
	a.waitingMu.Unlock()
	if a.poster != nil {
		a.poster.SetBadge(notify.BadgeCount(n, focusedWaiting, a.appIsFront()))
	}
	a.refreshTrayMenu()
}

func (a *App) waitingSnapshotLocked() (waiting int, focusedWaiting bool) {
	waiting = len(a.waiting)
	if a.focusedSessionID != "" {
		_, focusedWaiting = a.waiting[a.focusedSessionID]
	}
	return waiting, focusedWaiting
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
	return a.store.Update(func(cfg *config.AppConfig) {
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
