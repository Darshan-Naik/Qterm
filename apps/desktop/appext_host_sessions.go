package main

import (
	"fmt"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/appext"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/git"
	"qterm/internal/managed"
	"qterm/internal/project"
	"qterm/internal/sessionlaunch"
)

// Sessions an extension starts, and what it may do with them. It stands
// where the user does: never the plain shell, never a session only to be
// read, and it archives, removes or starts over only the ones it started.

// agentChoices is every agent the user has on, with its chat support.
func (a *App) agentChoices() []appext.AgentInfo {
	dataDir := ""
	if a.store != nil {
		dataDir = a.store.DataDir()
	}
	def := a.defaultAdapterID()
	view := a.defaultSessionView()
	out := make([]appext.AgentInfo, 0, 6)
	for _, cli := range agentcli.ListCLIs(dataDir) {
		if cli.ID == "plain" || a.isProviderDisabled(cli.ID) || (!cli.Installed && !cli.Available) {
			continue
		}
		_, chatOK := a.chatProvider(cli.ID)
		info := appext.AgentInfo{
			ID: cli.ID, Name: cli.Name, IsDefault: cli.ID == def, Chat: chatOK,
			DefaultView: sessionlaunch.ViewCLI, Models: []appext.AgentModel{}, PermissionModes: []string{},
		}
		if chatOK {
			if view == sessionlaunch.ViewChat {
				info.DefaultView = sessionlaunch.ViewChat
			}
			info.PermissionModes = chat.AgentModes(a.agentModes(cli.ID))
			var models []chat.ModelInfo
			if a.chatCatalog != nil {
				models = a.chatCatalog.KnownModels(cli.ID)
			} else {
				models = chat.DefaultModelsForAdapter(cli.ID)
			}
			for _, m := range models {
				efforts := m.Efforts
				if efforts == nil {
					efforts = []string{}
				}
				info.Models = append(info.Models, appext.AgentModel{
					ID: m.ID, Label: m.Label, Description: m.Description, Efforts: efforts,
				})
			}
		}
		out = append(out, info)
	}
	return out
}

func (c *appextCallbacks) ListAgents() []appext.AgentInfo {
	return c.app.agentChoices()
}

func (c *appextCallbacks) CreateSession(req appext.CreateSessionRequest) (appext.SessionInfo, error) {
	a := c.app
	if a == nil || a.store == nil {
		return appext.SessionInfo{}, fmt.Errorf("The app is not ready.")
	}
	agentID := req.Agent
	if agentID == "" {
		agentID = a.defaultAdapterID()
	}
	var agent *appext.AgentInfo
	for _, ag := range a.agentChoices() {
		if ag.ID == agentID {
			agent = &ag
			break
		}
	}
	if agent == nil {
		if agentID == "" {
			return appext.SessionInfo{}, fmt.Errorf("No agent is set up.")
		}
		return appext.SessionInfo{}, fmt.Errorf("No agent %q. agents.list names the ones that can be used.", agentID)
	}
	view := req.View
	if view == sessionlaunch.ViewChat && !agent.Chat {
		return appext.SessionInfo{}, fmt.Errorf("%s has no chat view.", agent.Name)
	}
	if view == "" {
		view = agent.DefaultView
	}
	projectID := req.ProjectID
	if projectID != "" && projectID != project.HomeID {
		if _, ok := a.projects.Get(projectID); !ok {
			return appext.SessionInfo{}, fmt.Errorf("No project %q.", projectID)
		}
	}
	dto, err := a.createAgentSessionWarm(sessionlaunch.Spec{
		ProjectID: projectID, Name: req.Name, Cwd: req.Cwd, AdapterID: agent.ID, View: view,
		CreatedBy: "extension", ExtensionID: req.ExtensionID, Background: req.Background,
	}, false)
	if err != nil {
		return appext.SessionInfo{}, err
	}
	if view == sessionlaunch.ViewChat {
		// For this session only, set before its connection starts; the
		// user's defaults for new chats stay as they are.
		if a.chat != nil && (req.Model != "" || req.Effort != "" || req.PermissionMode != "") {
			a.chat.SyncMeta(dto.ID, req.PermissionMode, req.Model, req.Effort)
		}
		a.warmChat(dto.ID)
	}
	if req.Background {
		a.watchBackgroundSessions()
	} else if req.Reveal && a.app != nil {
		a.emit("app:focus-session", dto.ID)
	}
	if strings.TrimSpace(req.Prompt) != "" {
		if err := a.submitPromptWhenUp(dto.ID, req.Prompt); err != nil {
			return appext.SessionInfo{}, err
		}
	}
	if info, ok := c.GetSession(dto.ID); ok {
		return info, nil
	}
	return appext.SessionInfo{
		ID: dto.ID, Name: dto.Name, ProjectID: dto.ProjectID, Cwd: dto.Cwd, Agent: agent.ID,
		View: view, State: "idle", CreatedAt: dto.CreatedAt.UnixMilli(),
		ExtensionID: req.ExtensionID, Background: req.Background,
	}, nil
}

func (c *appextCallbacks) ArchiveSession(sessionID string) error {
	return c.app.ArchiveSession(sessionID)
}

// RemoveSession takes it out of the app, archived or not. The agent's own
// record of the conversation stays on disk.
func (c *appextCallbacks) RemoveSession(sessionID string) error {
	meta, ok := c.app.sessionMeta(sessionID)
	if !ok {
		return fmt.Errorf("No session %q.", sessionID)
	}
	if !meta.Archived {
		if err := c.app.ArchiveSession(sessionID); err != nil {
			return err
		}
	}
	return c.app.DeleteArchivedSession(sessionID)
}

// ResetSession starts a fresh conversation in the same session; the next
// prompt starts it.
func (c *appextCallbacks) ResetSession(sessionID string) error {
	a := c.app
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return fmt.Errorf("No session %q.", sessionID)
	}
	if a.activity.State(sessionID).Busy() {
		return fmt.Errorf("The agent is still working. Interrupt it first.")
	}
	if meta.View == sessionlaunch.ViewChat {
		a.closeSideChat(sessionID)
		a.closeACP(sessionID)
		a.instrOnce.Delete(sessionID)
		a.namesShared.Delete(sessionID)
		a.forgetHistory(sessionID)
		if a.chat != nil {
			a.chat.Clear(sessionID)
		}
	} else {
		a.stopCLIInPTY(sessionID)
	}
	a.activity.Forget(sessionID)
	a.clearAgentBindsForQterm(sessionID)
	a.handoffsWaiting().Clear(sessionID)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == sessionID {
				cfg.Sessions[i].AgentSessionID = ""
				cfg.Sessions[i].RewoundFrom = nil
				cfg.Sessions[i].EarlierConversations = nil
				return
			}
		}
	})
	if meta.View != sessionlaunch.ViewChat {
		adapter := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
		if cmd, err := a.agentLaunchCommand(adapter, agentcli.LaunchOptions{
			SessionID: sessionID, Cwd: meta.Cwd, ExtraArgs: meta.ExtraArgs,
		}); err == nil && strings.TrimSpace(cmd) != "" {
			_ = a.WriteSessionInternal(sessionID, cmd+"\r")
		}
	}
	if a.app != nil {
		a.emit("sessions:changed")
	}
	return nil
}

// ConnectorsStatus is the MCP servers an agent loads in a project. Never
// the server's address or command: those can hold secrets.
func (c *appextCallbacks) ConnectorsStatus(projectID, agent string, refresh bool) (any, error) {
	if projectID != "" && projectID != project.HomeID {
		if _, err := c.ProjectPath(projectID); err != nil {
			return nil, err
		}
	}
	if agent == "" {
		agent = c.app.defaultAdapterID()
	}
	res := c.app.McpStatus(projectID, agent, refresh)
	list := make([]map[string]any, 0, len(res.Servers))
	for _, s := range res.Servers {
		name := s.AgentName
		if name == "" {
			name = s.Name
		}
		list = append(list, map[string]any{
			"name": s.Name, "agentName": name, "kind": s.Kind,
			"plugin": s.Plugin, "status": s.Status, "detail": s.Detail,
		})
	}
	out := map[string]any{"supported": res.Supported, "checkedAt": res.CheckedAt, "connectors": list}
	if res.Error != "" {
		out["error"] = res.Error
	}
	return out, nil
}

// insideProject is path relative to the project's folder, never outside it.
func insideProject(path string) (string, error) {
	clean := filepath.Clean(strings.TrimSpace(path))
	if clean == "." || filepath.IsAbs(clean) || clean == ".." || strings.HasPrefix(clean, "../") {
		return "", fmt.Errorf("%q isn't a path inside the project.", path)
	}
	return clean, nil
}

func (c *appextCallbacks) GitBlame(projectID, path string) (any, error) {
	root, err := c.ProjectPath(projectID)
	if err != nil {
		return nil, err
	}
	rel, err := insideProject(path)
	if err != nil {
		return nil, err
	}
	b := git.GetBlame(root, rel)
	if b == nil {
		return nil, nil
	}
	// A line not committed yet has no hash: null rather than "".
	lines := make([]*string, len(b.Lines))
	for i := range b.Lines {
		if b.Lines[i] != "" {
			lines[i] = &b.Lines[i]
		}
	}
	return map[string]any{"commits": b.Commits, "lines": lines}, nil
}

func (c *appextCallbacks) GitCommit(projectID, hash string) (any, error) {
	root, err := c.ProjectPath(projectID)
	if err != nil {
		return nil, err
	}
	if info := git.ReadCommitRecord(root, hash); info != nil {
		return info, nil
	}
	return nil, fmt.Errorf("No commit %q.", hash)
}

func (c *appextCallbacks) PullRequestForCommit(projectID, hash string) (any, error) {
	l := c.app.pullRequestForCommitIn(projectID, hash)
	if !l.Available {
		return nil, fmt.Errorf("%s", l.Reason)
	}
	if l.PR == nil {
		return nil, nil
	}
	return l.PR, nil
}

// RefreshEditor has every file viewer ask extensions for line notes again.
func (c *appextCallbacks) RefreshEditor() {
	if c.app.app != nil {
		c.app.emit("appext:line-notes-changed")
	}
}

// ── Background runs ─────────────────────────────────────────────────────
// An extension's background runs are archived once their turn is done, so
// daily runs don't pile up. Done means it took the prompt up and went quiet,
// or never got going within the grace. One stopped on a question to the
// user waits for the answer; one pinned or in front is left where it is.

const (
	backgroundWatchEvery = 2 * time.Second
	backgroundStartGrace = 45 * time.Second
)

type backgroundRun struct {
	since   time.Time
	sawBusy bool
}

var (
	backgroundMu       sync.Mutex
	backgroundWatching bool
	backgroundRuns     = map[string]*backgroundRun{}
)

func (a *App) backgroundSessionIDs() []config.SessionMeta {
	if a.store == nil {
		return nil
	}
	var out []config.SessionMeta
	for _, s := range a.store.Get().Sessions {
		if s.Background && s.ExtensionID != "" && !s.Archived {
			out = append(out, s)
		}
	}
	return out
}

// watchBackgroundSessions starts following background runs if there are any
// and it isn't already.
func (a *App) watchBackgroundSessions() {
	if len(a.backgroundSessionIDs()) == 0 {
		return
	}
	backgroundMu.Lock()
	if backgroundWatching {
		backgroundMu.Unlock()
		return
	}
	backgroundWatching = true
	backgroundMu.Unlock()
	go func() {
		t := time.NewTicker(backgroundWatchEvery)
		defer t.Stop()
		for range t.C {
			if a.shuttingDown || !a.sweepBackgroundSessions() {
				backgroundMu.Lock()
				backgroundWatching = false
				backgroundMu.Unlock()
				return
			}
		}
	}()
}

// sweepBackgroundSessions archives finished runs; false once none are left.
func (a *App) sweepBackgroundSessions() bool {
	runs := a.backgroundSessionIDs()
	now := time.Now()
	var done []string
	backgroundMu.Lock()
	live := map[string]bool{}
	for _, s := range runs {
		live[s.ID] = true
		seen := backgroundRuns[s.ID]
		if seen == nil {
			seen = &backgroundRun{since: now}
			backgroundRuns[s.ID] = seen
		}
		state := a.activity.State(s.ID)
		if state.Busy() || state.Background() {
			seen.sawBusy = true
			continue
		}
		if state.NeedsUser() || (!seen.sawBusy && now.Sub(seen.since) < backgroundStartGrace) {
			continue
		}
		if s.Pinned || s.ID == a.focusedSession() || managed.IsReadOnly(a.harnessState(), s.ID) {
			continue
		}
		done = append(done, s.ID)
	}
	for id := range backgroundRuns {
		if !live[id] {
			delete(backgroundRuns, id)
		}
	}
	for _, id := range done {
		delete(backgroundRuns, id)
	}
	backgroundMu.Unlock()
	for _, id := range done {
		_ = a.ArchiveSession(id)
	}
	return len(runs) > len(done)
}
