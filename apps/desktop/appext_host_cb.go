package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"qterm/internal/agentusage"
	"qterm/internal/appext"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/fsx"
	"qterm/internal/git"
	"qterm/internal/notch"
	"qterm/internal/sessionlaunch"
)

var appextAskSeq atomic.Int64

type appextAskPending struct {
	ch chan any
}

var (
	appextAskMu sync.Mutex
	appextAsks  = map[string]*appextAskPending{}
)

func (c *appextCallbacks) GetSession(sessionID string) (appext.SessionInfo, bool) {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return appext.SessionInfo{}, false
	}
	meta, ok := c.app.sessionMeta(sessionID)
	if !ok {
		return appext.SessionInfo{}, false
	}
	return c.describeSession(meta), true
}

func (c *appextCallbacks) PromptSession(sessionID, prompt string) error {
	if c.app == nil {
		return fmt.Errorf("The app is not ready.")
	}
	return c.app.submitPrompt(sessionID, prompt)
}

func (c *appextCallbacks) InterruptSession(sessionID string) error {
	if c.app == nil {
		return fmt.Errorf("The app is not ready.")
	}
	return c.app.interruptAgent(sessionID)
}

func (c *appextCallbacks) ActiveWorkspace() map[string]any {
	focusedID := c.app.focusedSession()
	out := map[string]any{
		"projectId": nil, "sessionId": nil,
		// The same session, by its older name.
		"focusedSessionId": focusedID,
	}
	if focusedID != "" {
		out["sessionId"] = focusedID
	}
	if meta, ok := c.app.sessionMeta(focusedID); ok {
		out["projectId"] = meta.ProjectID
		out["cwd"] = meta.Cwd
	}
	return out
}

// GetChat is a session's conversation: the app's own record of it, with the
// view it is in and how it is doing. Pictures stay out: they are large, and
// an extension asked for the words.
func (c *appextCallbacks) GetChat(sessionID string) (any, error) {
	if c.app == nil {
		return nil, fmt.Errorf("The app is not ready.")
	}
	meta, ok := c.app.sessionMeta(sessionID)
	if !ok {
		return nil, fmt.Errorf("No session %q.", sessionID)
	}
	type described struct {
		chat.State
		View   string `json:"view"`
		Status string `json:"status"`
	}
	if !c.app.isChatView(meta.ID) {
		return described{
			State: chat.State{SessionID: meta.ID, Items: []chat.Item{}}, View: sessionlaunch.ViewCLI, Status: "closed",
		}, nil
	}
	state := c.app.GetChatState(meta.ID)
	items := make([]chat.Item, len(state.Items))
	for i, item := range state.Items {
		items[i] = appextChatItem(item)
	}
	state.Items = items
	status := "idle"
	if state.Working {
		status = "working"
	} else if state.Error != "" {
		status = "error"
	}
	return described{State: state, View: sessionlaunch.ViewChat, Status: status}, nil
}

// appextChatItem is a timeline item as extensions get it.
func appextChatItem(item chat.Item) chat.Item {
	item.Thumbnails, item.Images = nil, nil
	return item
}

func (c *appextCallbacks) ListBots() []map[string]any {
	cfg := c.app.store.Get()
	now := time.Now().UnixMilli()
	out := make([]map[string]any, 0, len(cfg.Bots))
	for _, b := range cfg.Bots {
		jobs := []map[string]any{}
		for _, j := range cfg.BotJobs {
			if j.BotID == b.ID {
				jobs = append(jobs, map[string]any{
					"id": j.ID, "title": j.Title, "status": j.Status, "projectId": j.ProjectID,
				})
			}
		}
		item := map[string]any{
			"id": b.ID, "name": b.Name, "purpose": b.Purpose, "color": b.Color,
			"icon": b.Icon, "face": b.Icon, "sessionId": b.SessionID, "mood": nil, "jobs": jobs,
		}
		if b.Expression != nil && b.Expression.Until > now {
			item["mood"] = b.Expression.Mood
			item["moodUntil"] = b.Expression.Until
		}
		out = append(out, item)
	}
	return out
}

func (c *appextCallbacks) ExpressBot(botID, mood string, durationMs int64) error {
	if c.app == nil {
		return fmt.Errorf("The app is not ready.")
	}
	if mood != "" && !bots.ValidMood(strings.ToLower(mood)) {
		return fmt.Errorf("\"mood\" must be one of %s, or null to clear it.", strings.Join(bots.Moods, ", "))
	}
	return c.app.SetBotMood(botID, mood, bots.MoodDuration(float64(durationMs)/1000).Milliseconds())
}

func (c *appextCallbacks) GitStatus(projectID string) (any, error) {
	path, err := c.ProjectPath(projectID)
	if err != nil {
		return nil, err
	}
	return git.LoadSnapshot(path), nil
}

func (c *appextCallbacks) GitBranches(projectID string) (any, error) {
	path, err := c.ProjectPath(projectID)
	if err != nil {
		return nil, err
	}
	return git.ListBranchSet(path), nil
}

func (c *appextCallbacks) ListFiles(projectID, relPath string) (any, error) {
	path, err := c.ProjectPath(projectID)
	if err != nil {
		return nil, err
	}
	return fsx.ReadDir(path, relPath), nil
}

func (c *appextCallbacks) ReadFile(projectID, relPath string) (any, error) {
	path, err := c.ProjectPath(projectID)
	if err != nil {
		return nil, err
	}
	return fsx.ReadFile(path, relPath), nil
}

func (c *appextCallbacks) WriteFile(projectID, relPath, content string) error {
	path, err := c.ProjectPath(projectID)
	if err != nil {
		return err
	}
	res := fsx.WriteFile(path, relPath, content)
	if !res.OK {
		if res.Error != "" {
			return fmt.Errorf("%s", res.Error)
		}
		return fmt.Errorf("Could not write that file.")
	}
	return nil
}

// terminalInfo is a terminal as extensions see it, what runs in it read from
// where the agents' own terminal tools read it.
func (c *appextCallbacks) terminalInfo(meta config.SessionMeta) appext.Terminal {
	state := (&controlHost{app: c.app}).terminalState(meta.ID, map[string]any{})
	out := appext.Terminal{
		ID: meta.ID, SessionID: meta.ID, Name: meta.Name, ProjectID: meta.ProjectID, Cwd: meta.Cwd,
		State: string(c.app.activity.State(meta.ID).Bucket()),
	}
	out.Running, _ = state["running"].(bool)
	if code, ok := state["lastExitCode"].(int); ok {
		out.ExitCode = &code
	}
	return out
}

func (c *appextCallbacks) ListTerminals(projectID string) []appext.Terminal {
	out := []appext.Terminal{}
	for _, s := range c.app.store.Get().Sessions {
		if s.Archived || isAgentSessionMeta(s) || (projectID != "" && s.ProjectID != projectID) {
			continue
		}
		out = append(out, c.terminalInfo(s))
	}
	return out
}

// CreateTerminal opens one in the project named, or beside the session in
// front. It is listed as opened for the user, like an agent's.
func (c *appextCallbacks) CreateTerminal(req appext.CreateTerminalRequest) (appext.Terminal, error) {
	if req.ProjectID == "" {
		if meta, ok := c.app.sessionMeta(c.app.focusedSession()); ok {
			req.ProjectID = meta.ProjectID
			if req.Cwd == "" {
				req.Cwd = meta.Cwd
			}
		}
	}
	made, err := (&controlHost{app: c.app}).CreateTerminal("", map[string]any{
		"projectId": req.ProjectID, "cwd": req.Cwd, "name": req.Name, "command": req.Command,
	})
	if err != nil {
		return appext.Terminal{}, err
	}
	view, _ := made.(map[string]any)
	id, _ := view["id"].(string)
	meta, ok := c.app.sessionMeta(id)
	if !ok {
		return appext.Terminal{}, fmt.Errorf("The terminal closed as it opened.")
	}
	info := c.terminalInfo(meta)
	if req.Command != "" {
		info.Command = &req.Command
	}
	return info, nil
}

func (c *appextCallbacks) ReadTerminal(id string, maxChars int) (appext.Terminal, string, bool, error) {
	meta, ok := c.app.sessionMeta(id)
	if !ok {
		return appext.Terminal{}, "", false, fmt.Errorf("No terminal %q.", id)
	}
	// One more than is given out, to know whether there was more.
	text, _ := c.app.sessionOutputTail(id, maxChars+1)
	runes := []rune(text)
	truncated := len(runes) > maxChars
	if truncated {
		text = string(runes[len(runes)-maxChars:])
	}
	return c.terminalInfo(meta), text, truncated, nil
}

func (c *appextCallbacks) InterruptTerminal(id string) error {
	_, err := (&controlHost{app: c.app}).InterruptTerminal("", map[string]any{"terminalId": id})
	return err
}

func (c *appextCallbacks) ShowNotification(b appext.Banner) error {
	if c.app == nil {
		return fmt.Errorf("The app is not ready.")
	}
	c.app.announce(announcement{
		tag: fmt.Sprintf("appext-%d", time.Now().UnixNano()), kind: notch.KindInfo,
		title: b.Title, body: b.Body, from: b.From,
	})
	return nil
}

func (c *appextCallbacks) ClipboardRead() (string, error) {
	if c.app == nil || c.app.app == nil {
		return "", fmt.Errorf("The app is not ready.")
	}
	text, _ := c.app.app.Clipboard.Text()
	return text, nil
}

func (c *appextCallbacks) ClipboardWrite(text string) error {
	if c.app == nil || c.app.app == nil {
		return fmt.Errorf("The app is not ready.")
	}
	c.app.app.Clipboard.SetText(text)
	return nil
}

// UIAsk puts a question to the user in the main window and waits for the
// answer, however long they take. Nil when the window went, or was reloaded,
// with it still up.
func (c *appextCallbacks) UIAsk(extensionID, action string, params map[string]any) (any, error) {
	if c.app == nil || c.app.app == nil {
		return nil, fmt.Errorf("The app is not ready.")
	}
	reqID := fmt.Sprintf("ask-%d", appextAskSeq.Add(1))
	pending := &appextAskPending{ch: make(chan any, 1)}
	appextAskMu.Lock()
	appextAsks[reqID] = pending
	appextAskMu.Unlock()
	defer func() {
		appextAskMu.Lock()
		delete(appextAsks, reqID)
		appextAskMu.Unlock()
	}()

	if !c.app.emitToMain("appext:ui", map[string]any{
		"extensionId": extensionID,
		"action":      action,
		"params":      params,
		"requestId":   reqID,
	}) {
		return nil, fmt.Errorf("The app's window is closed.")
	}
	return <-pending.ch, nil
}

// dropAppextAsks answers what was up when the main window's page was
// replaced: nothing is left to answer it.
func dropAppextAsks() {
	appextAskMu.Lock()
	defer appextAskMu.Unlock()
	for _, pending := range appextAsks {
		select {
		case pending.ch <- nil:
		default:
		}
	}
}

// ResolveAppExtensionUIAsk is the user's answer to a confirm, prompt, menu or dialog.
func (a *App) ResolveAppExtensionUIAsk(requestID string, resultJSON string) {
	requestID = strings.TrimSpace(requestID)
	if requestID == "" {
		return
	}
	appextAskMu.Lock()
	pending := appextAsks[requestID]
	appextAskMu.Unlock()
	if pending == nil {
		return
	}
	var result any
	if strings.TrimSpace(resultJSON) != "" {
		_ = json.Unmarshal([]byte(resultJSON), &result)
	}
	select {
	case pending.ch <- result:
	default:
	}
}

// UsageReport is the agents' plan usage (limits and resets), not machine load;
// system.usage covers CPU and memory.
func (c *appextCallbacks) UsageReport() (any, error) {
	type named struct {
		agentusage.Report
		// Agent is adapterId as every other call names it.
		Agent string `json:"agent"`
	}
	out := []named{}
	for _, r := range c.app.ListAgentUsage() {
		out = append(out, named{Report: r, Agent: r.AdapterID})
	}
	return out, nil
}
