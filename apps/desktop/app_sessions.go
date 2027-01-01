package main

import (
	"encoding/base64"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/config"
	"qterm/internal/project"
	ptymgr "qterm/internal/pty"
	"qterm/internal/sessionlaunch"
)

// ListAgentSessions returns on-disk agent history (no plugin/PATH required).
// Matches title first, then prompt text, then anything said in the whole
// conversation (from three characters).
func (a *App) ListAgentSessions(query, cliID string) []agentcli.AgentSession {
	return a.agentSessions(query, cliID, 80)
}

func (a *App) agentSessions(query, cliID string, limit int) []agentcli.AgentSession {
	list := agentcli.ListSessions(a.store.DataDir(), agentcli.SessionQuery{
		Query: query,
		CLI:   cliID,
		Limit: limit,
	})
	return append(list, a.searchHistoryConversations(query, cliID, list)...)
}

// projectOfFolder is the project a folder belongs to, one of its worktrees
// included; empty when none has it.
func (a *App) projectOfFolder(dir string) string {
	dir = strings.TrimSpace(dir)
	if dir == "" || a.projects == nil {
		return ""
	}
	if id, _, ok := a.findProjectByPath(dir); ok {
		return id
	}
	if p, ok := a.projectOfWorktree(filepath.Clean(dir)); ok {
		return p.ID
	}
	return ""
}

// reopenConversation brings a past conversation back as a session, in the view
// the user has their sessions open in.
func (a *App) reopenConversation(past agentcli.AgentSession, projectID, name string) (SessionDTO, error) {
	if _, chats := a.chatProvider(past.CLI); chats && a.defaultSessionView() == sessionlaunch.ViewChat {
		cwd := past.Cwd
		if !isDir(cwd) {
			cwd = ""
		}
		return a.createAgentSession(sessionlaunch.Spec{
			ProjectID: projectID, Cwd: cwd, Name: name, AdapterID: past.CLI,
			View: sessionlaunch.ViewChat, ResumeID: past.ID,
		})
	}
	dto, err := a.ResumeAgentSession(past.CLI, past.ID, projectID)
	if err == nil && name != "" && name != dto.Name && a.renameSession(dto.ID, name, renameAgent) {
		dto.Name = name
	}
	return dto, err
}

// ResumeAgentSession asks the CLI adapter for the resume command, opens a
// terminal, and types the command to continue the session.
// projectID selects the Qterm project scope; empty means home/unbound (cwd still used).
// If this agent session is already bound to a live terminal, that terminal is returned
// instead of opening a duplicate.
func (a *App) ResumeAgentSession(cli, sessionID, projectID string) (SessionDTO, error) {
	if cli == "" || sessionID == "" {
		return SessionDTO{}, fmt.Errorf("missing agent session")
	}

	if qid := a.lookupAgentBind(sessionID); qid != "" {
		if _, ok := a.pty.Get(qid); ok {
			return a.sessionDTOFromID(qid), nil
		}
		a.clearAgentBind(sessionID)
	}

	// Any part of a chat opens the whole of it, not a second session on that
	// part alone.
	if held, ok := a.sessionHolding(sessionID); ok {
		if held.Archived {
			return a.UnarchiveSession(held.ID)
		}
		if _, live := a.pty.Get(held.ID); live {
			return a.sessionDTOFromID(held.ID), nil
		}
	}

	spec, err := agentcli.Resume(cli, sessionID)
	if err != nil {
		return SessionDTO{}, err
	}
	if strings.TrimSpace(spec.Command) == "" {
		return SessionDTO{}, fmt.Errorf("adapter returned empty resume command")
	}

	if projectID != "" {
		if _, ok := a.projects.Get(projectID); !ok {
			projectID = ""
		}
	}

	name := strings.TrimSpace(spec.Title)
	if name == "" {
		if p, ok := agentcli.Find(cli); ok {
			name = p.Name()
		} else {
			name = cli
		}
	}
	if len(name) > 48 {
		name = name[:45] + "…"
	}

	cwd := strings.TrimSpace(spec.Cwd)
	dto, err := a.CreateSession(projectID, name, cwd)
	if err != nil {
		return SessionDTO{}, err
	}
	a.bindAgentSession(sessionID, dto.ID)
	a.persistSessionAgent(dto.ID, cli, sessionID)
	a.setSessionAccount(dto.ID, a.store.Get().AccountInUse(cli))
	a.writeResumeCommand(dto.ID, cli, sessionID)

	return dto, nil
}

func (a *App) writeResumeCommand(qtermID, cli, sessionID string) {
	if qtermID == "" || cli == "" || sessionID == "" {
		return
	}
	meta, _ := a.sessionMeta(qtermID)
	cmd, err := a.agentResumeCommand(cli, sessionID, meta.Cwd)
	if err != nil {
		return
	}
	a.typeAgentCommand(qtermID, cli, cmd, 350*time.Millisecond)
}

// ActiveAgentBinds returns live agent conversation id → Qterm terminal id.
func (a *App) ActiveAgentBinds() map[string]string {
	a.agentMu.Lock()
	snap := make(map[string]string, len(a.agentBind))
	for k, v := range a.agentBind {
		if k != "" && v != "" {
			snap[k] = v
		}
	}
	a.agentMu.Unlock()

	out := make(map[string]string, len(snap))
	if a.store != nil {
		// A chat holds its conversation without a terminal bind, and every
		// part of one that switched agents.
		for id, meta := range sessionsByConversation(a.store.Get().Sessions, false) {
			if _, ok := a.pty.Get(meta.ID); ok {
				out[id] = meta.ID
			}
		}
	}
	for k, v := range snap {
		if _, ok := a.pty.Get(v); ok {
			out[k] = v
		}
	}
	return out
}

type SessionDTO struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	ProjectID string    `json:"projectId"`
	Cwd       string    `json:"cwd"`
	Pinned    bool      `json:"pinned"`
	CreatedAt time.Time `json:"createdAt"`
	AgentCLI  string    `json:"agentCli,omitempty"`
	Kind      string    `json:"kind,omitempty"`
	View      string    `json:"view,omitempty"`
	AdapterID string    `json:"adapterId,omitempty"`
	// AccountID is which of its agent's accounts it runs on, empty for the
	// agent's own login.
	AccountID       string `json:"accountId,omitempty"`
	ParentSessionID string `json:"parentSessionId,omitempty"`
	CreatedBy       string `json:"createdBy,omitempty"`
	BotID           string `json:"botId,omitempty"`
	// BotRun is set on what a bot started in a project, and says who holds it.
	BotRun *config.BotRun `json:"botRun,omitempty"`
	// KeptBy is the bot that has the session to itself: a worker, or what it runs
	// in a project. It is listed, named and coloured by the bot.
	KeptBy      string    `json:"keptBy,omitempty"`
	Archived    bool      `json:"archived,omitempty"`
	ArchivedAt  time.Time `json:"archivedAt,omitempty"`
	SortOrder   int       `json:"sortOrder,omitempty"`
	ExtensionID string    `json:"extensionId,omitempty"`
	Background  bool      `json:"background,omitempty"`
	// Worktree is the worktree it works in, empty in the project's own checkout.
	Worktree string `json:"worktree,omitempty"`
	// Delegated is the work another session gave it, and how that stands.
	Delegated *config.DelegatedTask `json:"delegated,omitempty"`
	// LimitResume is set while its agent waits for a usage limit to reset.
	LimitResume *config.LimitResume `json:"limitResume,omitempty"`
}

func (a *App) sessionDTO(s *ptymgr.Session) SessionDTO {
	dto := SessionDTO{
		ID: s.ID, Name: s.Name, ProjectID: s.ProjectID, Cwd: s.Cwd, Pinned: s.Pinned, CreatedAt: s.CreatedAt,
		AgentCLI: a.sessionAgentCLI(s.ID),
		Worktree: a.sessionWorktree(s.ProjectID, s.Cwd),
	}
	if meta, ok := a.sessionMeta(s.ID); ok {
		dto.Kind = meta.Kind
		dto.View = meta.View
		dto.AdapterID, dto.AccountID = meta.AdapterID, a.accountOf(meta)
		dto.ParentSessionID = meta.ParentSessionID
		dto.CreatedBy = meta.CreatedBy
		dto.BotID = meta.BotID
		dto.BotRun, dto.KeptBy = meta.BotRun, a.keptBy(meta.ID)
		dto.Archived = meta.Archived
		dto.ArchivedAt = meta.ArchivedAt
		dto.SortOrder = meta.SortOrder
		dto.ExtensionID = meta.ExtensionID
		dto.Background = meta.Background
		dto.Delegated, dto.LimitResume = meta.Delegated, meta.LimitResume
		if dto.AgentCLI == "" {
			dto.AgentCLI = meta.AgentCLI
		}
		if dto.AdapterID == "" {
			dto.AdapterID = meta.AdapterID
			if dto.AdapterID == "" {
				dto.AdapterID = meta.AgentCLI
			}
		}
	}
	return dto
}

func (a *App) ListSessions() []SessionDTO {
	if a.pty == nil {
		return []SessionDTO{}
	}
	live := a.pty.List()
	out := make([]SessionDTO, 0, len(live))
	for _, s := range live {
		out = append(out, a.sessionDTO(s))
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.Before(out[j].CreatedAt)
	})
	return out
}

func (a *App) CreateSession(projectID, name, cwd string) (SessionDTO, error) {
	return a.createShellSession(projectID, name, cwd, "", true)
}

// CreatePanelTerminal creates a shell dedicated to the bottom terminal panel,
// isolated from project sidebar sessions.
func (a *App) CreatePanelTerminal(projectID, name, cwd string) (SessionDTO, error) {
	return a.createShellSession(projectID, name, cwd, createdByTerminalPanel, false)
}

func (a *App) createShellSession(projectID, name, cwd, createdBy string, nudge bool) (SessionDTO, error) {
	if cwd == "" && projectID != "" && projectID != project.HomeID {
		if p, ok := a.projects.Get(projectID); ok {
			cwd = p.Path
		}
	}
	sess, err := a.pty.Create(ptymgr.CreateOpts{
		Name: name, ProjectID: projectID, Cwd: cwd,
	})
	if err != nil {
		return SessionDTO{}, err
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		meta := config.SessionMeta{
			ID:        sess.ID,
			Name:      sess.Name,
			ProjectID: sess.ProjectID,
			Cwd:       sess.Cwd,
			Pinned:    sess.Pinned,
			CreatedAt: sess.CreatedAt,
			CreatedBy: createdBy,
		}
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == sess.ID {
				cfg.Sessions[i] = meta
				return
			}
		}
		cfg.Sessions = append(cfg.Sessions, meta)
	})
	dto := a.sessionDTO(sess)
	if createdBy != "" && dto.CreatedBy == "" {
		dto.CreatedBy = createdBy
	}
	a.emit("sessions:changed")
	if nudge {
		// New terminal → queue 10s / 20s / 50s connect-nudge checks.
		a.enqueueConnectNudgeChecks(sess.ID)
	}
	return dto, nil
}

func (a *App) WriteSession(id, data string) error {
	if err := a.guardUserInput(id); err != nil {
		return err
	}
	a.noteStopKey(id, []byte(data))
	return a.pty.WriteInput(id, []byte(data))
}

func (a *App) WriteSessionBytes(id string, b64 string) error {
	if err := a.guardUserInput(id); err != nil {
		return err
	}
	raw, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return err
	}
	a.noteStopKey(id, raw)
	return a.pty.WriteInput(id, raw)
}

func (a *App) ResizeSession(id string, cols, rows int) error {
	if cols <= 0 || rows <= 0 {
		return nil
	}
	if cols > 0xffff {
		cols = 0xffff
	}
	if rows > 0xffff {
		rows = 0xffff
	}
	return a.pty.Resize(id, uint16(cols), uint16(rows))
}

func (a *App) KillSession(id string) error {
	if err := a.guardUserLifecycle(id); err != nil {
		return err
	}
	// Helpers an agent started under it go with it.
	for _, sub := range subSessionsOf(a.store.Get(), id) {
		if a.guardUserLifecycle(sub) == nil {
			_ = a.killSessionUnchecked(sub)
		}
	}
	return a.killSessionUnchecked(id)
}

func (a *App) killSessionUnchecked(id string) error {
	a.taskClosed(id)
	// Persist removal before kill so onPtyExit doesn't race incorrectly.
	a.removeSessionMeta(id)
	a.stopSession(id)
	if a.running() {
		a.emit("sessions:changed")
	}
	return nil
}

// focusedSession returns the currently focused terminal session id safely.
func (a *App) focusedSession() string {
	a.focusMu.RLock()
	id := a.focusedSessionID
	a.focusMu.RUnlock()
	return id
}

// SetFocusedSession records which terminal the UI is focused on.
func (a *App) SetFocusedSession(id string) {
	a.focusMu.Lock()
	a.focusedSessionID = id
	a.focusMu.Unlock()
	if id != "" && a.appIsFront() {
		a.seenSessionNotifications(id)
	}
	a.refreshBadge()
}

func (a *App) PromoteSession(id, projectID string) error {
	if err := a.guardUserLifecycle(id); err != nil {
		return err
	}
	sess, ok := a.pty.Get(id)
	if !ok {
		return os.ErrNotExist
	}
	cwd := sess.Cwd
	if projectID != project.HomeID {
		if p, ok := a.projects.Get(projectID); ok {
			cwd = p.Path
		}
	}
	a.pty.SetProject(id, projectID, cwd)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == id {
				cfg.Sessions[i].ProjectID = projectID
				cfg.Sessions[i].Cwd = cwd
			}
		}
	})
	a.emit("sessions:changed")
	return nil
}
