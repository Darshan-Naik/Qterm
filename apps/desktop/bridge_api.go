package main

import (
	"fmt"
	"os"
	"qterm/internal/agentcli"
	"qterm/internal/agentcli/bridge"
	"qterm/internal/config"
	"qterm/internal/notch"
	"strings"
)

func (a *App) startAgentBridge() {
	onIntent := func(intent agentcli.Intent) {
		cwd, _ := intent.Payload["cwd"].(string)
		cliID := intent.SessionID
		if sid := a.resolveSessionForAgent(cliID, cwd, intent.TerminalID); sid != "" {
			a.syncPersistedAgent(sid, intent.HookID, cliID, intent.Type, intent.Payload)
			intent.SessionID = sid
			intent.TerminalID = sid
		}

		if intent.Type == agentcli.IntentAutoTitle {
			name, _ := intent.Payload["name"].(string)
			if intent.SessionID != "" && name != "" {
				_ = a.applyFirstPromptTitle(intent.SessionID, name)
			}
			a.trySlashAutoTitle(intent.SessionID)
			return
		}
		if intent.Type == agentcli.IntentRename {
			source, _ := intent.Payload["source"].(string)
			name, _ := intent.Payload["name"].(string)
			if source == "rename_slash_auto" && intent.SessionID != "" {
				path, _ := intent.Payload["transcriptPath"].(string)
				a.armSlashAutoTitle(intent.SessionID, path)
				return
			}
			if intent.SessionID != "" && name != "" {
				if source == "rename_slash" {
					_ = a.applySlashSessionTitle(intent.SessionID, name)
				} else {
					_ = a.applyHookSessionTitle(intent.SessionID, name)
				}
			}
			a.trySlashAutoTitle(intent.SessionID)
			return
		}
		a.trySlashAutoTitle(intent.SessionID)
		a.observeHarnessIntent(intent.Type, intent.SessionID, intent.Payload)
		a.noteAgentEvent(intent)
		if a.app == nil {
			return
		}
		a.emitHookIntent(intent)
	}
	srv, err := bridge.NewServer(a.store.DataDir(), onIntent, &bridgeAPI{app: a})
	if err != nil {
		println("agent bridge:", err.Error())
		return
	}
	if err := srv.Start(); err != nil {
		println("agent bridge start:", err.Error())
		return
	}
	a.bridge = srv
	agentcli.RefreshInstalledRelays(a.store.DataDir())
	a.plugins = newPluginGate()
	go func() {
		a.upgradeOutdatedAgentCLIs(a.plugins)
		a.autoConnectAvailableCLIs()
	}()
}

func (a *App) ListAgentCLIs() []agentcli.CLIInfo {
	raw := agentcli.ListCLIs(a.store.DataDir())
	list := make([]agentcli.CLIInfo, 0, len(raw))
	for _, item := range raw {
		if item.ID == "plain" {
			continue
		}
		list = append(list, item)
	}
	recorded := a.store.Get().AgentCLIs
	if recorded == nil {
		recorded = map[string]string{}
	}
	dirty := false
	next := map[string]string{}
	for i := range list {
		a, _ := agentcli.Find(list[i].ID)
		if a != nil && agentcli.SkipPluginVersion(a) {
			list[i].Outdated = false
			list[i].Version = ""
			list[i].ExpectedVersion = ""
			continue
		}
		ver := recorded[list[i].ID]
		list[i].ApplyConnectionVersion(ver)
		if list[i].Installed {
			if ver != "" {
				next[list[i].ID] = ver
			}
		} else if _, ok := recorded[list[i].ID]; ok {
			dirty = true
		}
	}
	if dirty || len(next) != len(recorded) {
		_ = a.store.Update(func(cfg *config.AppConfig) {
			cfg.AgentCLIs = next
		})
	}
	return list
}

func (a *App) InstallAgentCLI(id string) (agentcli.InstallResult, error) {
	exe, _ := os.Executable()
	result, err := agentcli.Install(id, a.store.DataDir(), exe)
	if err != nil {
		return result, err
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		if cfg.AgentCLIs == nil {
			cfg.AgentCLIs = map[string]string{}
		}
		cfg.AgentCLIs[id] = agentcli.PluginVersion()
	})
	result.Installed = true
	if result.Message == "" {
		result.Message = "Connected (plugin " + agentcli.PluginVersion() + ")"
	}
	return result, nil
}

func (a *App) UninstallAgentCLI(id string) error {
	if err := agentcli.Uninstall(id, a.store.DataDir()); err != nil {
		return err
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		if cfg.AgentCLIs == nil {
			return
		}
		delete(cfg.AgentCLIs, id)
	})
	return nil
}

func (a *App) GetAgentToolsCaps(cliID string) (agentcli.ToolsCaps, error) {
	return agentcli.GetToolsCaps(cliID)
}

func (a *App) ListAgentTools(cliID string) ([]agentcli.ToolItem, error) {
	return agentcli.ListTools(cliID)
}

// ListAgentToolsIn lists a CLI's tools plus the project's own (project skills).
func (a *App) ListAgentToolsIn(cliID, projectPath string) ([]agentcli.ToolItem, error) {
	return agentcli.ListToolsIn(cliID, projectPath)
}

func (a *App) InstallAgentTool(cliID, kind, source string) error {
	defer a.toolsChanged(cliID)
	return agentcli.InstallTool(cliID, agentcli.ToolKind(kind), source)
}

func (a *App) UninstallAgentTool(cliID, kind, toolID string) error {
	defer a.toolsChanged(cliID)
	return agentcli.UninstallTool(cliID, agentcli.ToolKind(kind), toolID)
}

func (a *App) SetAgentToolEnabled(cliID, kind, toolID string, enabled bool) error {
	defer a.toolsChanged(cliID)
	return agentcli.SetToolEnabled(cliID, agentcli.ToolKind(kind), toolID, enabled)
}

func (a *App) UpdateAgentTool(cliID, kind, toolID string) error {
	defer a.toolsChanged(cliID)
	return agentcli.UpdateTool(cliID, agentcli.ToolKind(kind), toolID)
}

// isProviderDisabled reports whether a provider is off: the user switched it
// off in Settings, or it is an opt-in provider whose CLI isn't installed.
func (a *App) isProviderDisabled(id string) bool {
	if a == nil || a.store == nil || id == "" {
		return false
	}
	if a.store.Get().DisabledProviders[id] {
		return true
	}
	return optInAbsent(id)
}

// optInAbsent is an opt-in provider whose CLI isn't on this machine: it
// stays out of pickers until installed.
func optInAbsent(id string) bool {
	ad, ok := agentcli.Find(id)
	return ok && agentcli.IsOptIn(id) && !ad.Installed()
}

// DisabledProviders returns the providers that are off: switched off by the
// user, or opt-in providers not installed here.
func (a *App) DisabledProviders() map[string]bool {
	out := map[string]bool{}
	if a == nil || a.store == nil {
		return out
	}
	for k, v := range a.store.Get().DisabledProviders {
		if v {
			out[k] = true
		}
	}
	for _, ad := range agentcli.AgentAdapters() {
		if agentcli.IsOptIn(ad.ID()) && !ad.Installed() {
			out[ad.ID()] = true
		}
	}
	return out
}

// SetProviderEnabled switches a provider on or off. Enabling an available CLI
// auto-connects its hooks/MCP integration silently; disabling the current default
// promotes another enabled provider automatically.
func (a *App) SetProviderEnabled(id string, enabled bool) (map[string]bool, error) {
	if a == nil || a.store == nil {
		return nil, fmt.Errorf("not ready")
	}
	id = strings.TrimSpace(id)
	if id == "" || id == "plain" {
		return a.DisabledProviders(), nil
	}
	if err := a.store.Update(func(cfg *config.AppConfig) {
		if cfg.DisabledProviders == nil {
			cfg.DisabledProviders = map[string]bool{}
		}
		if enabled {
			delete(cfg.DisabledProviders, id)
		} else {
			cfg.DisabledProviders[id] = true
			if cfg.DefaultAdapterID == id {
				cfg.DefaultAdapterID = ""
			}
		}
	}); err != nil {
		return nil, err
	}
	if enabled {
		for _, cli := range a.ListAgentCLIs() {
			if cli.ID == id && cli.Available && !cli.Installed {
				if _, err := a.InstallAgentCLI(id); err != nil {
					println("provider auto-connect:", id, err.Error())
				}
				break
			}
		}
	}
	if a.app != nil && !a.shuttingDown {
		a.providersChanged()
	}
	return a.DisabledProviders(), nil
}

// autoConnectAvailableCLIs connects detected agent CLIs automatically on launch
// unless the user disabled them, removing manual "Connect" setup friction.
func (a *App) autoConnectAvailableCLIs() {
	if a == nil || a.store == nil {
		return
	}
	connected := false
	for _, cli := range a.ListAgentCLIs() {
		if cli.ID == "plain" || !cli.Available || cli.Installed || a.isProviderDisabled(cli.ID) {
			continue
		}
		if _, err := a.InstallAgentCLI(cli.ID); err != nil {
			println("agent auto-connect:", cli.ID, err.Error())
			continue
		}
		println("agent auto-connected:", cli.ID)
		connected = true
	}
	if connected && a.app != nil && !a.shuttingDown {
		a.providersChanged()
	}
}

// providersChanged tells the UI, and what follows the agents in use, that one
// was added, switched on or off, or made the default.
func (a *App) providersChanged() {
	a.emit("providers:changed", nil)
	a.providerUpdates().Kick()
	go a.usage().AgentsChanged()
}

// upgradeOutdatedAgentCLIs runs on launch after an app update (or any time the
// installed Qterm plugin is older than this build). Connected CLIs get a fresh
// skills, hooks, and MCP package, including copies the CLI cached at install time.
// With a gate, each agent's sessions wait there until it is done.
func (a *App) upgradeOutdatedAgentCLIs(gate *pluginGate) {
	var behind []agentcli.CLIInfo
	var ids []string
	for _, cli := range a.ListAgentCLIs() {
		if cli.Installed && (cli.Outdated || agentcli.PluginSnapshotsStale(cli.ID)) {
			behind = append(behind, cli)
			ids = append(ids, cli.ID)
		}
	}
	if gate != nil {
		gate.hold(ids)
	}
	var names []string
	for _, cli := range behind {
		_, err := a.InstallAgentCLI(cli.ID)
		if gate != nil {
			gate.release(cli.ID)
		}
		if err != nil {
			println("agent plugin upgrade:", cli.ID, err.Error())
			continue
		}
		println("agent plugin upgraded:", cli.ID, "→", agentcli.PluginVersion())
		if cli.Name != "" {
			names = append(names, cli.Name)
		}
	}
	a.notePluginRefresh(names)
}

func (a *App) notePluginRefresh(names []string) {
	if a == nil || len(names) == 0 {
		return
	}
	cp := append([]string{}, names...)
	a.pluginRefreshMu.Lock()
	a.pluginRefresh = cp
	a.pluginRefreshMu.Unlock()
	if a.app != nil && !a.shuttingDown {
		a.emit("app:plugins-refreshed", cp)
	}
}

// ConsumePluginRefresh returns CLI names whose Qterm plugin was refreshed on this
// launch, once. The UI shows that after an update.
func (a *App) ConsumePluginRefresh() []string {
	if a == nil {
		return []string{}
	}
	a.pluginRefreshMu.Lock()
	defer a.pluginRefreshMu.Unlock()
	out := a.pluginRefresh
	a.pluginRefresh = nil
	if out == nil {
		return []string{}
	}
	return out
}

type bridgeAPI struct{ app *App }

func (b *bridgeAPI) CreateTerminal(projectID, name, cwd string) (map[string]any, error) {
	projectID, cwd = b.app.resolveCreateTerminalTarget(projectID, cwd)
	sess, err := b.app.CreateSession(projectID, name, cwd)
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"id": sess.ID, "name": sess.Name, "projectId": sess.ProjectID, "cwd": sess.Cwd,
	}, nil
}

func (b *bridgeAPI) RenameTerminal(id, name string) error {
	id = b.app.resolveSessionForAgent(id, "", id)
	if id == "" {
		return fmt.Errorf("no agent terminal — call get_terminal_id first, or open an agent in a pane")
	}
	if looksLikeAgentStatusTitle(name) {
		return fmt.Errorf("refusing status title %q", name)
	}
	if !b.app.renameSession(id, name, renameAgent) {
		return fmt.Errorf("session not found")
	}
	return nil
}

func (b *bridgeAPI) ListTerminals() ([]map[string]any, error) {
	list := b.app.ListSessions()
	out := make([]map[string]any, 0, len(list))
	for _, s := range list {
		out = append(out, map[string]any{
			"id": s.ID, "name": s.Name, "projectId": s.ProjectID, "cwd": s.Cwd,
		})
	}
	return out, nil
}

func (b *bridgeAPI) GetTerminal(id string) (map[string]any, error) {
	resolved := b.app.resolveSessionForAgent("", "", id)
	if resolved == "" {
		return nil, fmt.Errorf("could not identify this terminal — is the agent running inside a Qterm pane?")
	}
	s, ok := b.app.pty.Get(resolved)
	if !ok {
		return nil, fmt.Errorf("session not found")
	}
	return map[string]any{
		"id": s.ID, "name": s.Name, "projectId": s.ProjectID, "cwd": s.Cwd,
	}, nil
}

func (b *bridgeAPI) CreateProject(path, name string) (map[string]any, error) {
	p, err := b.app.AddProject(path, name)
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": p.ID, "name": p.Name, "path": p.Path}, nil
}

func (b *bridgeAPI) RenameProject(id, name string) error {
	return b.app.RenameProject(id, name)
}

func (b *bridgeAPI) DeleteProject(id string) error {
	id = strings.TrimSpace(id)
	if id == "" {
		return fmt.Errorf("project id is required")
	}
	if _, ok := b.app.projects.Get(id); !ok {
		return fmt.Errorf("project %q not found", id)
	}
	return b.app.RemoveProject(id)
}

func (b *bridgeAPI) ListProjects() ([]map[string]any, error) {
	list := b.app.ListProjects()
	out := make([]map[string]any, 0, len(list))
	for _, p := range list {
		out = append(out, map[string]any{"id": p.ID, "name": p.Name, "path": p.Path})
	}
	return out, nil
}

func (b *bridgeAPI) SetTheme(theme string) error {
	if err := b.app.SaveTheme(theme); err != nil {
		return err
	}
	if b.app.app != nil {
		b.app.emit("app:theme", theme)
	}
	return nil
}

func (b *bridgeAPI) GetTheme() string {
	return b.app.GetConfig().Theme
}

func (b *bridgeAPI) FocusSession(id string) error {
	id = b.app.resolveSessionForAgent(id, "", id)
	if id == "" {
		return fmt.Errorf("session not found")
	}
	if _, ok := b.app.pty.Get(id); !ok {
		return fmt.Errorf("session not found")
	}
	b.app.SetFocusedSession(id)
	if b.app.app != nil {
		b.app.emit("app:focus-session", id)
	}
	return nil
}

func (b *bridgeAPI) SplitTerminal(id, direction, name string) (map[string]any, error) {
	id = b.app.resolveSessionForAgent(id, "", id)
	if id == "" {
		return nil, fmt.Errorf("session not found")
	}
	src, ok := b.app.pty.Get(id)
	if !ok {
		return nil, fmt.Errorf("session not found")
	}
	dir := strings.ToLower(strings.TrimSpace(direction))
	switch dir {
	case "down", "below", "vertical":
		dir = "down"
	default:
		dir = "right"
	}
	sess, err := b.app.CreateSession(src.ProjectID, strings.TrimSpace(name), src.Cwd)
	if err != nil {
		return nil, err
	}
	if b.app.app != nil {
		b.app.emit("app:split-session", map[string]any{
			"besideId":  id,
			"newId":     sess.ID,
			"name":      sess.Name,
			"projectId": sess.ProjectID,
			"cwd":       sess.Cwd,
			"direction": dir,
		})
	}
	return map[string]any{
		"id": sess.ID, "name": sess.Name, "projectId": sess.ProjectID, "cwd": sess.Cwd, "direction": dir,
	}, nil
}

func (b *bridgeAPI) WriteTerminal(id, data string, submit bool) error {
	id = b.app.resolveSessionForAgent(id, "", id)
	if id == "" {
		return fmt.Errorf("session not found")
	}
	if data == "" && !submit {
		return fmt.Errorf("data is empty")
	}
	if submit && !strings.HasSuffix(data, "\r") && !strings.HasSuffix(data, "\n") {
		data += "\r"
	}
	// Agent MCP path: bypass user managed locks (owner/control drives workers).
	return b.app.WriteSessionInternal(id, data)
}

func (b *bridgeAPI) NotifyUser(title, body, sessionID string, focus bool) error {
	sessionID = b.app.resolveSessionForAgent(sessionID, "", sessionID)
	if strings.TrimSpace(title) == "" {
		title = b.app.sessionNotifyName(sessionID)
	}
	if strings.TrimSpace(body) == "" {
		body = "An agent needs you in Qterm."
	}
	b.app.noteAttention(sessionID, title, body)
	b.app.announce(announcement{
		tag: "mcp-" + sessionID, kind: notch.KindInput,
		title: title, body: body, sessionID: sessionID, reply: true,
	})
	if focus {
		b.app.revealWindow()
		if sessionID != "" && b.app.app != nil {
			b.app.emit("app:focus-session", sessionID)
		}
	}
	return nil
}

func (b *bridgeAPI) ListUnread() ([]map[string]any, error) {
	return b.app.listUnread(), nil
}

func (b *bridgeAPI) JumpUnread() (map[string]any, error) {
	id := b.app.jumpUnread()
	if id == "" {
		return map[string]any{"ok": true, "id": ""}, nil
	}
	if err := b.FocusSession(id); err != nil {
		return nil, err
	}
	return map[string]any{"ok": true, "id": id}, nil
}

func (b *bridgeAPI) OpenPathInIDE(path, sessionID string) error {
	path = strings.TrimSpace(path)
	if path == "" {
		sessionID = b.app.resolveSessionForAgent(sessionID, "", sessionID)
		if sessionID != "" {
			if s, ok := b.app.pty.Get(sessionID); ok {
				path = s.Cwd
			}
		}
	}
	return b.app.OpenInIDE(path)
}
