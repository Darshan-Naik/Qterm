package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"qterm/internal/appext"
	"qterm/internal/fsx"
	"qterm/internal/git"
	"qterm/internal/notify"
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
	for _, s := range c.ListSessions("") {
		if s.ID == sessionID {
			return s, true
		}
	}
	return appext.SessionInfo{}, false
}

func (c *appextCallbacks) CreateSession(projectID, name, cwd, adapterID, view, prompt string) (appext.SessionInfo, error) {
	if c.app == nil {
		return appext.SessionInfo{}, fmt.Errorf("The app is not ready.")
	}
	adapterID = strings.TrimSpace(adapterID)
	view = sessionlaunch.NormalizeView(view)
	var dto SessionDTO
	var err error
	if adapterID != "" || view == sessionlaunch.ViewChat {
		dto, err = c.app.createAgentSession(sessionlaunch.Spec{
			ProjectID: projectID,
			Name:      name,
			Cwd:       cwd,
			AdapterID: adapterID,
			View:      view,
			CreatedBy: "extension",
		})
	} else {
		dto, err = c.app.CreateSession(projectID, name, cwd)
	}
	if err != nil {
		return appext.SessionInfo{}, err
	}
	if strings.TrimSpace(prompt) != "" {
		go func(sid, p string) {
			time.Sleep(150 * time.Millisecond)
			_ = c.app.submitPrompt(sid, p)
		}(dto.ID, prompt)
	}
	info, ok := c.GetSession(dto.ID)
	if !ok {
		info = appext.SessionInfo{
			ID: dto.ID, Name: dto.Name, ProjectID: dto.ProjectID, Cwd: dto.Cwd,
			Agent: adapterID, View: view, CreatedAt: dto.CreatedAt.UnixMilli(),
		}
	}
	return info, nil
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
	return c.app.WriteSessionInternal(sessionID, "\x1b")
}

func (c *appextCallbacks) ActiveWorkspace() map[string]any {
	out := map[string]any{
		"focusedSessionId": c.app.focusedSessionID,
	}
	if meta, ok := c.app.sessionMeta(c.app.focusedSessionID); ok {
		out["projectId"] = meta.ProjectID
		out["cwd"] = meta.Cwd
	}
	return out
}

func (c *appextCallbacks) GetChat(sessionID string) (any, error) {
	if c.app == nil {
		return nil, fmt.Errorf("The app is not ready.")
	}
	return c.app.GetChatState(sessionID), nil
}

func (c *appextCallbacks) ListBots() []map[string]any {
	bots := c.app.ListBots()
	out := make([]map[string]any, 0, len(bots))
	for _, b := range bots {
		item := map[string]any{
			"id": b.ID, "name": b.Name, "color": b.Color, "icon": b.Icon,
		}
		if b.Expression != nil {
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
	return c.app.SetBotMood(botID, mood, durationMs)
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

func (c *appextCallbacks) ListTerminals() []map[string]any {
	out := make([]map[string]any, 0)
	for _, s := range c.ListSessions("") {
		out = append(out, map[string]any{
			"sessionId": s.ID, "name": s.Name, "projectId": s.ProjectID,
			"cwd": s.Cwd, "state": s.State, "agent": s.Agent,
		})
	}
	return out
}

func (c *appextCallbacks) CreateTerminal(name, cwd string) (map[string]any, error) {
	projectID := ""
	if meta, ok := c.app.sessionMeta(c.app.focusedSessionID); ok {
		projectID = meta.ProjectID
		if cwd == "" {
			cwd = meta.Cwd
		}
	}
	dto, err := c.app.CreateSession(projectID, name, cwd)
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"sessionId": dto.ID, "name": dto.Name, "projectId": dto.ProjectID, "cwd": dto.Cwd,
	}, nil
}

func (c *appextCallbacks) ReadTerminal(sessionID string, maxBytes int) (string, error) {
	if c.app == nil || c.app.scrollback == nil {
		return "", fmt.Errorf("The app is not ready.")
	}
	if maxBytes <= 0 {
		maxBytes = 64_000
	}
	data, _ := c.app.scrollback.Snapshot(sessionID)
	if len(data) == 0 {
		return "", nil
	}
	if len(data) > maxBytes {
		data = data[len(data)-maxBytes:]
	}
	if looksMostlyText(data) {
		return string(data), nil
	}
	return base64.StdEncoding.EncodeToString(data), nil
}

func looksMostlyText(b []byte) bool {
	if len(b) == 0 {
		return true
	}
	bad := 0
	for _, c := range b {
		if c == 0 {
			return false
		}
		if c < 9 || (c > 13 && c < 32) {
			bad++
		}
	}
	return bad*10 < len(b)
}

func (c *appextCallbacks) InterruptTerminal(sessionID string) error {
	return c.InterruptSession(sessionID)
}

func (c *appextCallbacks) ShowNotification(title, body string) error {
	if c.app == nil {
		return fmt.Errorf("The app is not ready.")
	}
	if strings.TrimSpace(title) == "" {
		title = "Extension"
	}
	c.app.noteAttention("", title, body)
	if c.app.poster != nil {
		c.app.poster.Post(notify.Note{
			ID:    fmt.Sprintf("appext-%d", time.Now().UnixNano()),
			Title: title,
			Body:  body,
		})
	}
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

	c.app.emit("appext:ui", map[string]any{
		"extensionId": extensionID,
		"action":      action,
		"params":      params,
		"requestId":   reqID,
	})

	timer := time.NewTimer(120 * time.Second)
	defer timer.Stop()
	select {
	case res := <-pending.ch:
		return res, nil
	case <-timer.C:
		return nil, fmt.Errorf("The user did not answer in time.")
	}
}

// ResolveAppExtensionUIAsk completes a ui.confirm / ui.prompt / ui.showMenu request.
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
	reports := c.app.ListAgentUsage()
	if reports == nil {
		return []any{}, nil
	}
	return reports, nil
}
