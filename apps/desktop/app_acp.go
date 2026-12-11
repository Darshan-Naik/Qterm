package main

import (
	"fmt"
	"os"
	"strings"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/config"
)

type acpSession struct {
	conn     core.ChatConnection
	adapter  string
	resumeID string
}

type chatContextSnap struct {
	Used  int    `json:"used"`
	Max   int    `json:"max"`
	Model string `json:"model,omitempty"`
}

type chatHostBridge struct {
	app       *App
	sessionID string
}

func (a *App) ensureACP(sessionID string) (core.ChatConnection, error) {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return nil, fmt.Errorf("session not found")
	}
	a.acpMu.Lock()
	if a.acpSessions == nil {
		a.acpSessions = map[string]*acpSession{}
	}
	if s := a.acpSessions[sessionID]; s != nil && s.conn != nil {
		conn := s.conn
		a.acpMu.Unlock()
		return conn, nil
	}
	a.acpMu.Unlock()

	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return nil, fmt.Errorf("session not found")
	}
	adapterID := strings.TrimSpace(meta.AdapterID)
	if adapterID == "" {
		adapterID = strings.TrimSpace(meta.AgentCLI)
	}
	provider, ok := agentcli.ChatFor(adapterID)
	if !ok {
		return nil, fmt.Errorf("This agent has no chat mode.")
	}

	host := &chatHostBridge{app: a, sessionID: sessionID}
	opts := core.ChatStartOptions{
		SessionID:      sessionID,
		Cwd:            meta.Cwd,
		ResumeID:       meta.AgentSessionID,
		PermissionMode: chat.ModeAsk,
		MCPServers:     a.acpMCPServers(sessionID),
	}
	if a.chat != nil {
		st := a.chat.Snapshot(sessionID)
		if st.PermissionMode != "" {
			opts.PermissionMode = st.PermissionMode
		}
		if st.Model != "" {
			opts.Model = st.Model
		}
	}
	conn, err := provider.StartChat(opts, host)
	if err != nil {
		return nil, err
	}
	a.acpMu.Lock()
	a.acpSessions[sessionID] = &acpSession{conn: conn, adapter: adapterID, resumeID: opts.ResumeID}
	a.acpMu.Unlock()
	return conn, nil
}

func (a *App) acpMCPServers(sessionID string) []map[string]any {
	exe, _ := os.Executable()
	if exe == "" {
		return nil
	}
	token := ""
	dataDir := ""
	if a.store != nil {
		dataDir = a.store.DataDir()
		if t, err := core.LoadOrCreateToken(dataDir); err == nil {
			token = t
		}
	}
	server := core.QtermMCPServer(exe, dataDir, token)
	envMap, _ := server["env"].(map[string]any)
	if envMap == nil {
		envMap = map[string]any{}
	}
	envMap["QTERM_SESSION_ID"] = sessionID
	envList := make([]any, 0, len(envMap))
	for k, v := range envMap {
		envList = append(envList, map[string]any{"name": k, "value": fmt.Sprint(v)})
	}
	args, _ := server["args"].([]any)
	return []map[string]any{{
		"name":    "qterm",
		"command": server["command"],
		"args":    args,
		"env":     envList,
	}}
}

func (a *App) closeACP(sessionID string) {
	a.acpMu.Lock()
	s := a.acpSessions[sessionID]
	delete(a.acpSessions, sessionID)
	a.acpMu.Unlock()
	if s != nil && s.conn != nil {
		s.conn.Close()
	}
	a.approvalMu.Lock()
	for id, ch := range a.approvals {
		if strings.HasPrefix(id, sessionID+"\x00") {
			close(ch)
			delete(a.approvals, id)
		}
	}
	a.approvalMu.Unlock()
}

func (a *App) acpConn(sessionID string) (core.ChatConnection, bool) {
	a.acpMu.Lock()
	defer a.acpMu.Unlock()
	s := a.acpSessions[sessionID]
	if s == nil || s.conn == nil {
		return nil, false
	}
	return s.conn, true
}

func (a *App) deliverViaACP(sessionID, prompt string) error {
	conn, err := a.ensureACP(sessionID)
	if err != nil {
		return err
	}
	conn.Send(prompt, nil, false)
	return nil
}

func (a *App) adapterSupportsChat(sessionID string) bool {
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return false
	}
	id := meta.AdapterID
	if id == "" {
		id = meta.AgentCLI
	}
	_, ok = agentcli.ChatFor(id)
	return ok
}

// ChatAnswerApproval answers a pending agent permission or question.
func (a *App) ChatAnswerApproval(sessionID, approvalID, decision string, answers map[string]string) error {
	sessionID = strings.TrimSpace(sessionID)
	approvalID = strings.TrimSpace(approvalID)
	if sessionID == "" || approvalID == "" {
		return fmt.Errorf("Need a session and an approval id.")
	}
	key := sessionID + "\x00" + approvalID
	a.approvalMu.Lock()
	ch := a.approvals[key]
	delete(a.approvals, key)
	a.approvalMu.Unlock()
	if ch == nil {
		return fmt.Errorf("That approval is gone.")
	}
	resp := core.ChatApprovalResponse{Decision: decision, Answers: answers}
	select {
	case ch <- resp:
		return nil
	default:
		return fmt.Errorf("That approval is gone.")
	}
}

func (h *chatHostBridge) UpsertItem(item chat.Item) {
	if h.app.chat != nil {
		h.app.chat.UpsertItem(h.sessionID, item)
	}
}

func (h *chatHostBridge) SetWorking(working bool) {
	if h.app.chat != nil {
		h.app.chat.SetWorking(h.sessionID, working)
	}
}

func (h *chatHostBridge) SetMeta(meta core.ChatMeta) {
	if h.app.chat == nil {
		return
	}
	if meta.PermissionMode != "" {
		h.app.chat.SetPermissionMode(h.sessionID, meta.PermissionMode)
	}
	if meta.Model != "" {
		h.app.chat.SetModel(h.sessionID, meta.Model)
	}
	st := h.app.chat.Snapshot(h.sessionID)
	h.app.emit("chat:event", chat.Event{Type: "state", SessionID: h.sessionID, State: &st})
}

func (h *chatHostBridge) SetResumeID(id string) {
	id = strings.TrimSpace(id)
	if id == "" || h.app.store == nil {
		return
	}
	_ = h.app.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == h.sessionID {
				cfg.Sessions[i].AgentSessionID = id
				return
			}
		}
	})
	h.app.acpMu.Lock()
	if s := h.app.acpSessions[h.sessionID]; s != nil {
		s.resumeID = id
	}
	h.app.acpMu.Unlock()
}

func (h *chatHostBridge) SetCommands(commands []core.ChatCommand) {
	h.app.emit("chat:commands", map[string]any{
		"sessionId": h.sessionID,
		"commands":  commands,
	})
}

func (h *chatHostBridge) SetContext(used, max int) {
	model := ""
	if h.app.chat != nil {
		h.app.chat.SetContext(h.sessionID, used, max)
		model = h.app.chat.Snapshot(h.sessionID).Model
	}
	h.app.chatCtxMu.Lock()
	if h.app.chatContext == nil {
		h.app.chatContext = map[string]chatContextSnap{}
	}
	h.app.chatContext[h.sessionID] = chatContextSnap{Used: used, Max: max, Model: model}
	h.app.chatCtxMu.Unlock()
	h.app.emit("chat:context", map[string]any{
		"sessionId": h.sessionID,
		"used":      used,
		"max":       max,
		"model":     model,
	})
}

// ChatContext returns the last reported context meter for a chat session.
func (a *App) ChatContext(sessionID string) chatContextSnap {
	sessionID = strings.TrimSpace(sessionID)
	a.chatCtxMu.Lock()
	defer a.chatCtxMu.Unlock()
	if a.chatContext == nil {
		return chatContextSnap{}
	}
	return a.chatContext[sessionID]
}

func (h *chatHostBridge) RequestApproval(req core.ChatApproval, abort <-chan struct{}) (core.ChatApprovalResponse, error) {
	id := strings.TrimSpace(req.ID)
	if id == "" {
		id = "approval"
	}
	key := h.sessionID + "\x00" + id
	ch := make(chan core.ChatApprovalResponse, 1)
	h.app.approvalMu.Lock()
	if h.app.approvals == nil {
		h.app.approvals = map[string]chan core.ChatApprovalResponse{}
	}
	h.app.approvals[key] = ch
	h.app.approvalMu.Unlock()

	h.app.emit("chat:approval", map[string]any{
		"sessionId": h.sessionID,
		"approval":  req,
	})

	select {
	case <-abort:
		h.app.approvalMu.Lock()
		delete(h.app.approvals, key)
		h.app.approvalMu.Unlock()
		return core.ChatApprovalResponse{}, fmt.Errorf("cancelled")
	case resp, ok := <-ch:
		if !ok {
			return core.ChatApprovalResponse{}, fmt.Errorf("cancelled")
		}
		return resp, nil
	}
}

func (h *chatHostBridge) Closed(errMsg string) {
	h.app.closeACP(h.sessionID)
	if errMsg != "" && h.app.chat != nil {
		h.app.chat.UpsertItem(h.sessionID, chat.Item{
			Kind: "error", ID: "acp-closed", Text: errMsg,
		})
		h.app.chat.SetWorking(h.sessionID, false)
	}
}
