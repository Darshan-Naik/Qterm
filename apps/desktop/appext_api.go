package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"sync"

	"qterm/internal/appext"
	"qterm/internal/appmode"
	"qterm/internal/config"
	"qterm/internal/mcp"
	"qterm/internal/pullrequest"
)

type appextPersist struct {
	app *App
}

func (p *appextPersist) ListRecords() []appext.Record {
	cfg := p.app.store.Get()
	out := make([]appext.Record, 0, len(cfg.AppExtensions))
	for _, r := range cfg.AppExtensions {
		out = append(out, appext.Record{
			ID:                r.ID,
			Enabled:           r.Enabled,
			Source:            appext.Source{Kind: r.Source.Kind, Location: r.Source.Location},
			InstalledAt:       r.InstalledAt,
			Granted:           append([]string(nil), r.Granted...),
			BackgroundGranted: r.BackgroundGranted,
		})
	}
	return out
}

func (p *appextPersist) PutRecord(r appext.Record) {
	_ = p.app.store.Update(func(cfg *config.AppConfig) {
		rec := config.AppExtensionRecord{
			ID:                r.ID,
			Enabled:           r.Enabled,
			Source:            config.AppExtensionSource{Kind: r.Source.Kind, Location: r.Source.Location},
			InstalledAt:       r.InstalledAt,
			Granted:           append([]string(nil), r.Granted...),
			BackgroundGranted: r.BackgroundGranted,
		}
		for i := range cfg.AppExtensions {
			if cfg.AppExtensions[i].ID == r.ID {
				cfg.AppExtensions[i] = rec
				return
			}
		}
		cfg.AppExtensions = append(cfg.AppExtensions, rec)
	})
}

func (p *appextPersist) UpdateRecord(id string, mutate func(*appext.Record)) {
	_ = p.app.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.AppExtensions {
			if cfg.AppExtensions[i].ID != id {
				continue
			}
			cur := appext.Record{
				ID:                cfg.AppExtensions[i].ID,
				Enabled:           cfg.AppExtensions[i].Enabled,
				Source:            appext.Source{Kind: cfg.AppExtensions[i].Source.Kind, Location: cfg.AppExtensions[i].Source.Location},
				InstalledAt:       cfg.AppExtensions[i].InstalledAt,
				Granted:           append([]string(nil), cfg.AppExtensions[i].Granted...),
				BackgroundGranted: cfg.AppExtensions[i].BackgroundGranted,
			}
			mutate(&cur)
			cfg.AppExtensions[i] = config.AppExtensionRecord{
				ID:                cur.ID,
				Enabled:           cur.Enabled,
				Source:            config.AppExtensionSource{Kind: cur.Source.Kind, Location: cur.Source.Location},
				InstalledAt:       cur.InstalledAt,
				Granted:           append([]string(nil), cur.Granted...),
				BackgroundGranted: cur.BackgroundGranted,
			}
			return
		}
	})
}

func (p *appextPersist) RemoveRecord(id string) {
	_ = p.app.store.Update(func(cfg *config.AppConfig) {
		next := cfg.AppExtensions[:0]
		for _, r := range cfg.AppExtensions {
			if r.ID == id {
				continue
			}
			next = append(next, r)
		}
		cfg.AppExtensions = next
	})
}

type appextCallbacks struct {
	app *App
}

func (c *appextCallbacks) AppName() string    { return "Qterm" }
func (c *appextCallbacks) AppVersion() string { return appmode.AppVersion }

func (c *appextCallbacks) ListProjects() []appext.ProjectInfo {
	cfg := c.app.store.Get()
	out := make([]appext.ProjectInfo, 0, len(cfg.Projects))
	for _, p := range cfg.Projects {
		out = append(out, appext.ProjectInfo{ID: p.ID, Name: p.Name, Path: p.Path})
	}
	return out
}

func (c *appextCallbacks) ListSessions(projectID string) []appext.SessionInfo {
	cfg := c.app.store.Get()
	out := make([]appext.SessionInfo, 0, len(cfg.Sessions))
	for _, s := range cfg.Sessions {
		if projectID != "" && s.ProjectID != projectID {
			continue
		}
		state := "idle"
		c.app.waitingMu.Lock()
		if _, ok := c.app.waiting[s.ID]; ok {
			state = "waiting"
		}
		c.app.waitingMu.Unlock()
		out = append(out, appext.SessionInfo{
			ID:        s.ID,
			Name:      s.Name,
			ProjectID: s.ProjectID,
			Cwd:       s.Cwd,
			Agent:     s.AgentCLI,
			State:     state,
			CreatedAt: s.CreatedAt.UnixMilli(),
		})
	}
	return out
}

func (c *appextCallbacks) GetActivity() appext.Activity {
	cfg := c.app.store.Get()
	projects := map[string]config.ProjectMeta{}
	for _, p := range cfg.Projects {
		projects[p.ID] = p
	}
	activity := appext.Activity{
		Input:   []appext.ActivityBucket{},
		Done:    []appext.ActivityBucket{},
		Running: []appext.ActivityBucket{},
	}
	c.app.waitingMu.Lock()
	defer c.app.waitingMu.Unlock()
	for _, s := range cfg.Sessions {
		bucket := appext.ActivityBucket{SessionID: s.ID, Name: s.Name}
		if p, ok := projects[s.ProjectID]; ok {
			bucket.Project = p.Name
		}
		input, done, running := c.app.activityBucketOf(s.ID)
		if _, waiting := c.app.waiting[s.ID]; waiting || input {
			activity.Input = append(activity.Input, bucket)
			continue
		}
		if done {
			activity.Done = append(activity.Done, bucket)
		} else if running {
			activity.Running = append(activity.Running, bucket)
		}
	}
	return activity
}

func (c *appextCallbacks) RevealSession(sessionID string) error {
	if c.app.app == nil {
		return fmt.Errorf("The app is not ready.")
	}
	c.app.emit("app:focus-session", sessionID)
	return nil
}

func (c *appextCallbacks) NotifyToast(extensionID, message, description, tone string) error {
	if c.app.app == nil {
		return nil
	}
	c.app.emit("appext:toast", map[string]any{
		"extensionId": extensionID,
		"message":     message,
		"description": description,
		"tone":        tone,
	})
	return nil
}

func (c *appextCallbacks) UIRequest(extensionID, action string, params map[string]any) error {
	if c.app.app == nil {
		return fmt.Errorf("The app is not ready.")
	}
	c.app.emit("appext:ui", map[string]any{
		"extensionId": extensionID,
		"action":      action,
		"params":      params,
	})
	return nil
}

func (c *appextCallbacks) OpenURL(url string) error {
	if c.app.app == nil {
		return fmt.Errorf("The app is not ready.")
	}
	_ = c.app.app.Browser.OpenURL(url)
	return nil
}

func (c *appextCallbacks) ProjectPath(projectID string) (string, error) {
	for _, p := range c.app.store.Get().Projects {
		if p.ID == projectID {
			return p.Path, nil
		}
	}
	return "", fmt.Errorf("No project %q.", projectID)
}

// LinkedPullRequests is each live session's branch PR in the project. Lookups
// are cached per repository and branch, so sessions sharing one cost one call.
func (c *appextCallbacks) LinkedPullRequests(projectID string) ([]appext.LinkedPullRequest, error) {
	if _, err := c.ProjectPath(projectID); err != nil {
		return nil, err
	}
	var sessions []config.SessionMeta
	for _, s := range c.app.store.Get().Sessions {
		if s.ProjectID == projectID && !s.Archived && strings.TrimSpace(s.Cwd) != "" {
			sessions = append(sessions, s)
		}
	}
	found := make([]*pullrequest.Summary, len(sessions))
	var wg sync.WaitGroup
	for i, s := range sessions {
		wg.Add(1)
		go func(i int, cwd string) {
			defer wg.Done()
			found[i] = pullrequest.Default().BranchPR(cwd).PR
		}(i, s.Cwd)
	}
	wg.Wait()
	out := []appext.LinkedPullRequest{}
	for i, pr := range found {
		if pr == nil {
			continue
		}
		n := pr.Number
		out = append(out, appext.LinkedPullRequest{
			URL: pr.URL, Number: &n, SessionID: sessions[i].ID, Session: sessions[i].Name,
			Title: pr.Title, State: pr.State, Checks: pr.Checks,
		})
	}
	return out, nil
}

// OpenPullRequest shows the PR in the app's own panel. It is checked by
// number first, so it opens whether the PR is open, closed or merged.
func (c *appextCallbacks) OpenPullRequest(projectID string, number int) error {
	path, err := c.ProjectPath(projectID)
	if err != nil {
		return err
	}
	if c.app.app == nil {
		return fmt.Errorf("The app is not ready.")
	}
	res := pullrequest.Default().GetDetail(path, number, false)
	if !res.OK {
		return fmt.Errorf("Could not open pull request #%d. %s", number, res.Error)
	}
	c.app.emit("pr:open", map[string]any{"projectId": projectID, "number": number})
	return nil
}

func (c *appextCallbacks) FocusedSessionID() string {
	return c.app.focusedSessionID
}

func (c *appextCallbacks) WriteSession(sessionID, text string) error {
	if c.app == nil {
		return fmt.Errorf("The app is not ready.")
	}
	return c.app.WriteSession(sessionID, text)
}

func (a *App) startAppExtensions() {
	if a.store == nil {
		return
	}
	mgr, err := appext.NewManager(a.store.DataDir(), &appextPersist{app: a}, &appextCallbacks{app: a})
	if err != nil {
		println("app extensions:", err.Error())
		return
	}
	mgr.OnChanged = func(list []appext.Info) {
		if a.app == nil || a.shuttingDown {
			return
		}
		a.emit("appext:changed", list)
	}
	if err := mgr.Start(); err != nil {
		println("app extensions:", err.Error())
		return
	}
	a.appext = mgr
}

// ── MCP directory / mcpb / save ─────────────────────────────────────────────

func (a *App) SearchMcpDirectory(query string) mcp.DirectorySearchResult {
	entries, err := mcp.SearchDirectory(query)
	if err != nil {
		return mcp.DirectorySearchResult{OK: false, Error: err.Error()}
	}
	if entries == nil {
		entries = []mcp.DirectoryEntry{}
	}
	return mcp.DirectorySearchResult{OK: true, Entries: entries}
}

func (a *App) InstallMcpExtension() mcp.ExtensionInstallResult {
	if a.app == nil {
		return mcp.ExtensionInstallResult{OK: false, Error: "The app is not ready."}
	}
	path, err := a.openFileDialog("Install MCP extension", []fileDialogFilter{
		{DisplayName: "Desktop extensions", Pattern: "*.mcpb;*.dxt"},
	})
	if err != nil {
		return mcp.ExtensionInstallResult{OK: false, Error: err.Error()}
	}
	if strings.TrimSpace(path) == "" {
		return mcp.ExtensionInstallResult{OK: true, Draft: nil}
	}
	draft, err := mcp.InstallExtension(path, a.store.DataDir())
	if err != nil {
		return mcp.ExtensionInstallResult{OK: false, Error: err.Error()}
	}
	return mcp.ExtensionInstallResult{OK: true, Draft: &draft}
}

func (a *App) SaveMcpServer(cliID, name, scope, configJSON, previousJSON, projectPath string) error {
	var cfg mcp.ServerConfig
	if err := json.Unmarshal([]byte(configJSON), &cfg); err != nil {
		return fmt.Errorf("invalid server config: %w", err)
	}
	in := mcp.SaveInput{
		Name:        name,
		Scope:       scope,
		Config:      cfg,
		ProjectPath: projectPath,
		AdapterID:   cliID,
	}
	if strings.TrimSpace(previousJSON) != "" {
		var prev struct {
			Name  string `json:"name"`
			Scope string `json:"scope"`
		}
		if err := json.Unmarshal([]byte(previousJSON), &prev); err == nil && prev.Name != "" {
			in.Previous = &struct {
				Name  string
				Scope mcp.Scope
			}{Name: prev.Name, Scope: prev.Scope}
		}
	}
	return mcp.SaveServer(cliID, in)
}

func (a *App) RemoveMcpServer(cliID, name, scope, projectPath string) error {
	return mcp.RemoveServer(cliID, name, scope, projectPath)
}

// ── App extensions ──────────────────────────────────────────────────────────

func (a *App) ListAppExtensions() []appext.Info {
	if a.appext == nil {
		return []appext.Info{}
	}
	return a.appext.List()
}

func (a *App) SetAppExtensionEnabled(id string, enabled bool) {
	if a.appext != nil {
		a.appext.SetEnabled(id, enabled)
	}
}

func (a *App) ReloadAppExtension(id string) error {
	if a.appext == nil {
		return fmt.Errorf("Extensions are not ready.")
	}
	if a.appext.Reload(id) == nil {
		return fmt.Errorf("That extension is no longer installed.")
	}
	return nil
}

func (a *App) ApproveAppExtension(id string) {
	if a.appext != nil {
		a.appext.Approve(id)
	}
}

func (a *App) UninstallAppExtension(id string) error {
	if a.appext == nil {
		return fmt.Errorf("Extensions are not ready.")
	}
	return a.appext.Uninstall(id)
}

func (a *App) InstallAppExtension() map[string]any {
	if a.appext == nil || a.app == nil {
		return map[string]any{"ok": false, "error": "Extensions are not ready."}
	}
	path, err := a.openFileDialog("Install extension", []fileDialogFilter{
		{DisplayName: "Extension zip", Pattern: "*.zip"},
	})
	if err != nil {
		return map[string]any{"ok": false, "error": err.Error()}
	}
	if strings.TrimSpace(path) == "" {
		return map[string]any{"ok": true}
	}
	res := a.appext.Install(appext.InstallZip, path)
	if !res.OK {
		return map[string]any{"ok": false, "error": res.Error}
	}
	return map[string]any{"ok": true, "extension": res.Extension}
}

// InstallAppExtensionFromURL downloads and installs an extension zip over https.
func (a *App) InstallAppExtensionFromURL(rawURL string) map[string]any {
	if a.appext == nil {
		return map[string]any{"ok": false, "error": "Extensions are not ready."}
	}
	rawURL = strings.TrimSpace(rawURL)
	if rawURL == "" {
		return map[string]any{"ok": false, "error": "Need an https URL."}
	}
	res := a.appext.Install(appext.InstallURL, rawURL)
	if !res.OK {
		return map[string]any{"ok": false, "error": res.Error}
	}
	return map[string]any{"ok": true, "extension": res.Extension}
}

// InstallAppExtensionFromFolder installs an unpacked extension directory.
func (a *App) InstallAppExtensionFromFolder(folder string) map[string]any {
	if a.appext == nil {
		return map[string]any{"ok": false, "error": "Extensions are not ready."}
	}
	folder = strings.TrimSpace(folder)
	if folder == "" {
		return map[string]any{"ok": false, "error": "Choose an extension folder."}
	}
	res := a.appext.Install(appext.InstallFolder, folder)
	if !res.OK {
		return map[string]any{"ok": false, "error": res.Error}
	}
	return map[string]any{"ok": true, "extension": res.Extension}
}

// RevealAppExtension reveals an installed extension's directory in Finder.
func (a *App) RevealAppExtension(id string) error {
	if a.appext == nil {
		return fmt.Errorf("Extensions are not ready.")
	}
	for _, info := range a.appext.List() {
		if info.ID == id {
			dir := strings.TrimSpace(a.appext.DirOf(info.ID, info.Source))
			if dir == "" {
				break
			}
			res := a.FsReveal("", dir)
			if !res.OK {
				return fmt.Errorf("%s", res.Error)
			}
			return nil
		}
	}
	return fmt.Errorf("Extension folder not found.")
}

func (a *App) AppExtensionLogs(id string) []appext.LogLine {
	if a.appext == nil {
		return nil
	}
	return a.appext.Logs(id)
}

// RunAppExtensionCommand asks an extension's background script to run a contributed command.
func (a *App) RunAppExtensionCommand(extensionID, commandID, argsJSON string) map[string]any {
	if a.appext == nil {
		return map[string]any{"ok": false, "error": "Extensions are not ready."}
	}
	var args any
	if strings.TrimSpace(argsJSON) != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return map[string]any{"ok": false, "error": "Invalid args."}
		}
	}
	result, err := a.appext.RunCommand(extensionID, commandID, args)
	if err != nil {
		return map[string]any{"ok": false, "error": err.Error()}
	}
	return map[string]any{"ok": true, "result": result}
}

func (a *App) CallAppExtension(extensionID, method, paramsJSON string) map[string]any {
	if a.appext == nil {
		return map[string]any{"ok": false, "error": "Extensions are not ready."}
	}
	var params any
	if strings.TrimSpace(paramsJSON) != "" {
		if err := json.Unmarshal([]byte(paramsJSON), &params); err != nil {
			return map[string]any{"ok": false, "error": "Invalid params."}
		}
	}
	result, err := a.appext.Call(extensionID, method, params)
	if err != nil {
		return map[string]any{"ok": false, "error": err.Error()}
	}
	return map[string]any{"ok": true, "result": result}
}

func (a *App) AppExtensionsAssetBase() appext.AssetInfo {
	if a.appext == nil {
		return appext.AssetInfo{}
	}
	return a.appext.AssetBase()
}

func (a *App) emitActivityChanged() {
	if a.appext == nil {
		return
	}
	cb := &appextCallbacks{app: a}
	a.appext.EmitEvent("activity.changed", cb.GetActivity(), "workspace:read")
}
