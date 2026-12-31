package main

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"qterm/internal/activity"
	"qterm/internal/agentcli"
	"qterm/internal/appext"
	"qterm/internal/appmode"
	"qterm/internal/appwin"
	"qterm/internal/config"
	"qterm/internal/managed"
	"qterm/internal/mcp"
	"qterm/internal/pullrequest"
)

type appextPersist struct {
	app *App
}

func appextRecordFrom(r config.AppExtensionRecord) appext.Record {
	return appext.Record{
		ID:                r.ID,
		Enabled:           r.Enabled,
		Source:            appext.Source{Kind: r.Source.Kind, Location: r.Source.Location, Sha: r.Source.Sha},
		InstalledAt:       r.InstalledAt,
		Granted:           append([]string(nil), r.Granted...),
		BackgroundGranted: r.BackgroundGranted,
		AutoUpdate:        r.AutoUpdate,
	}
}

func appextRecordTo(r appext.Record) config.AppExtensionRecord {
	return config.AppExtensionRecord{
		ID:                r.ID,
		Enabled:           r.Enabled,
		Source:            config.AppExtensionSource{Kind: r.Source.Kind, Location: r.Source.Location, Sha: r.Source.Sha},
		InstalledAt:       r.InstalledAt,
		Granted:           append([]string(nil), r.Granted...),
		BackgroundGranted: r.BackgroundGranted,
		AutoUpdate:        r.AutoUpdate,
	}
}

func (p *appextPersist) ListRecords() []appext.Record {
	cfg := p.app.store.Get()
	out := make([]appext.Record, 0, len(cfg.AppExtensions))
	for _, r := range cfg.AppExtensions {
		out = append(out, appextRecordFrom(r))
	}
	return out
}

func (p *appextPersist) PutRecord(r appext.Record) {
	_ = p.app.store.Update(func(cfg *config.AppConfig) {
		rec := appextRecordTo(r)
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
			cur := appextRecordFrom(cfg.AppExtensions[i])
			mutate(&cur)
			cfg.AppExtensions[i] = appextRecordTo(cur)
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

func (p *appextPersist) Paused() bool { return p.app.store.Get().ExtensionsPaused }

func (p *appextPersist) SetPaused(on bool) {
	_ = p.app.store.Update(func(cfg *config.AppConfig) { cfg.ExtensionsPaused = on })
	_ = p.app.store.SaveNow()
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
		out = append(out, appext.ProjectInfo{ID: p.ID, Name: p.Name, Path: p.Path, Color: p.Color})
	}
	return out
}

// ListSessions is every agent session; plain terminals are ListTerminals'.
func (c *appextCallbacks) ListSessions(projectID string) []appext.SessionInfo {
	cfg := c.app.store.Get()
	out := make([]appext.SessionInfo, 0, len(cfg.Sessions))
	for _, s := range cfg.Sessions {
		if !isAgentSessionMeta(s) || (projectID != "" && s.ProjectID != projectID) {
			continue
		}
		out = append(out, c.describeSession(s))
	}
	return out
}

// describeSession is a session as extensions see it.
func (c *appextCallbacks) describeSession(s config.SessionMeta) appext.SessionInfo {
	agent := s.AdapterID
	if agent == "" {
		agent = s.AgentCLI
	}
	view := ""
	if isAgentSessionMeta(s) {
		view = s.View
		if view == "" {
			view = "cli"
		}
	}
	state := c.app.activity.State(s.ID)
	return appext.SessionInfo{
		ID:          s.ID,
		Name:        s.Name,
		ProjectID:   s.ProjectID,
		Cwd:         s.Cwd,
		Agent:       agent,
		View:        view,
		State:       string(state.Bucket()),
		Doing:       appextDoing(state),
		Worktree:    c.worktreeName(s),
		IsBot:       s.BotID != "",
		CreatedAt:   s.CreatedAt.UnixMilli(),
		ExtensionID: s.ExtensionID,
		Background:  s.Background,
		Archived:    s.Archived,
		ReadOnly:    managed.IsReadOnly(c.app.harnessState(), s.ID),
	}
}

// worktreeName is the worktree a session works in, "" in the project's own folder.
func (c *appextCallbacks) worktreeName(s config.SessionMeta) string {
	if root := c.app.sessionWorktree(s.ProjectID, s.Cwd); root != "" {
		return filepath.Base(root)
	}
	return ""
}

// appextDoing is what an agent at work is doing, in the words extensions get.
func appextDoing(s activity.State) string {
	if s.Bucket() != activity.BucketRunning {
		return ""
	}
	switch s.Status {
	case activity.StatusSearching:
		return appext.DoingSearching
	case activity.StatusEditing:
		return appext.DoingEditing
	case activity.StatusRunning:
		return appext.DoingCommand
	case activity.StatusToolUse:
		return appext.DoingTool
	case activity.StatusConnecting:
		return appext.DoingConnecting
	case activity.StatusCompacting:
		return appext.DoingCompacting
	case activity.StatusBackground:
		return appext.DoingBackground
	}
	return appext.DoingThinking
}

// GetActivity is what the menu bar lists: sessions by what they want of the
// user, the latest to change first.
func (c *appextCallbacks) GetActivity() appext.Activity {
	rows := func(list []AgentActivityRow) []appext.ActivityBucket {
		out := make([]appext.ActivityBucket, len(list))
		for i, row := range list {
			out[i] = appext.ActivityBucket(row)
		}
		return out
	}
	now := c.app.resolvedTrayActivity()
	return appext.Activity{Input: rows(now.Input), Done: rows(now.Done), Running: rows(now.Running)}
}

func (c *appextCallbacks) KeepAwakeStatus() map[string]any {
	st := c.app.KeepAwakeStatus()
	return map[string]any{
		"mode": st.Mode, "active": st.Active, "lid": st.Lid,
		"lidAvailable": st.LidAvailable, "lidSupported": st.LidSupported,
	}
}

func (c *appextCallbacks) SetKeepAwake(mode string) error {
	_, err := c.app.SetKeepAwakeMode(mode)
	return err
}

func (c *appextCallbacks) RevealSession(sessionID string) error {
	if c.app.app == nil {
		return fmt.Errorf("The app is not ready.")
	}
	c.app.emit("app:focus-session", sessionID)
	return nil
}

func (c *appextCallbacks) NotifyToast(extensionID, message, description, tone string) error {
	c.app.emitToMain("appext:toast", map[string]any{
		"extensionId": extensionID,
		"message":     message,
		"description": description,
		"tone":        tone,
	})
	return nil
}

func (c *appextCallbacks) UIRequest(extensionID, action string, params map[string]any) error {
	c.app.appextBars.note(extensionID, action, params)
	if !c.app.emitToMain("appext:ui", map[string]any{
		"extensionId": extensionID,
		"action":      action,
		"params":      params,
	}) {
		return fmt.Errorf("The app's window is closed.")
	}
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

func (c *appextCallbacks) ListPullRequests(projectID, query, state string, include []int) (appext.PullRequestList, error) {
	path, err := c.ProjectPath(projectID)
	if err != nil {
		return appext.PullRequestList{}, err
	}
	return appext.ListPullRequests(path, query, state, include), nil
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
	return c.app.focusedSession()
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
	mgr.Confirm = a.confirmAppExtensionInstall
	mgr.OnChanged = func(list []appext.Info) {
		if a.app == nil || a.shuttingDown {
			return
		}
		a.emit("appext:changed", list)
		a.emitActivityLook()
	}
	mgr.OnPageEvent = func(ids []string, name string, payload any) {
		if a.app == nil || a.shuttingDown {
			return
		}
		a.emit("appext:event", map[string]any{"extensionIds": ids, "name": name, "payload": payload})
	}
	mgr.OnPaused = a.rebuildAppMenu
	if err := mgr.Start(); err != nil {
		println("app extensions:", err.Error())
		return
	}
	appext.SetUsageOwners(a.usageOwners)
	a.appext = mgr
	a.watchAppextState()
	a.watchBackgroundSessions()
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
	defer promptItems().Bust(cliID)
	edit := agentcli.MCPEdit{Name: name, Scope: scope, ProjectPath: projectPath}
	if err := json.Unmarshal([]byte(configJSON), &edit.Server); err != nil {
		return fmt.Errorf("invalid server config: %w", err)
	}
	if strings.TrimSpace(previousJSON) != "" {
		var prev struct {
			Name  string `json:"name"`
			Scope string `json:"scope"`
		}
		if err := json.Unmarshal([]byte(previousJSON), &prev); err != nil {
			return fmt.Errorf("invalid previous server: %w", err)
		}
		edit.PreviousName, edit.PreviousScope = prev.Name, prev.Scope
	}
	defer mcp.ClearStatusCache()
	return agentcli.SaveMCP(cliID, edit)
}

func (a *App) RemoveMcpServer(cliID, name, scope, projectPath string) error {
	defer promptItems().Bust(cliID)
	defer mcp.ClearStatusCache()
	return agentcli.RemoveMCP(cliID, name, scope, projectPath)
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

// SetAppExtensionsPaused holds every extension off, or lets the ones that are
// on run again. Each one's own switch stays as it was.
func (a *App) SetAppExtensionsPaused(on bool) {
	if a.appext != nil {
		a.appext.SetPaused(on)
	}
}

// AppExtensionsWindowReady: the main window has drawn. A launch that never
// gets here has the next one start with extensions held off, and that one
// says so here.
func (a *App) AppExtensionsWindowReady() {
	if a.appext == nil || a.app == nil {
		return
	}
	for _, said := range a.appextBars.all() {
		if a.appext.Registry().Active(said.extensionID) != nil {
			a.emitToMain("appext:ui", map[string]any{
				"extensionId": said.extensionID, "action": said.action, "params": said.params,
			})
		}
	}
	if !a.appext.WindowReady() {
		return
	}
	dlg := a.app.Dialog.Question().
		SetTitle("Extensions are off").
		SetMessage(appmode.AppTitle + " didn't finish starting last time.")
	dlg.AddButton("Keep Off").SetAsDefault().SetAsCancel()
	dlg.AddButton("Turn On").OnClick(func() { go a.SetAppExtensionsPaused(false) })
	dlg.Show()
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

// appextInstallResult is what the UI and agent tools get back.
func appextInstallResult(res appext.InstallResult) map[string]any {
	if !res.OK {
		return map[string]any{"ok": false, "installed": false, "error": res.Error}
	}
	out := map[string]any{"ok": true, "installed": res.Installed}
	if res.Extension != nil {
		out["extension"] = res.Extension
	}
	return out
}

func (a *App) installAppExtension(req appext.InstallRequest) map[string]any {
	if a.appext == nil {
		return map[string]any{"ok": false, "installed": false, "error": "Extensions are not ready."}
	}
	return appextInstallResult(a.appext.Install(req))
}

// confirmAppExtensionInstall asks before an install, naming the source and
// everything the extension will be able to do.
func (a *App) confirmAppExtensionInstall(req appext.ConsentRequest) bool {
	if a.app == nil {
		return false
	}
	c := appext.ConsentText(req)
	if said, asked := a.askInWindow(AppQuestion{Title: c.Title, Description: c.Message, ConfirmLabel: c.Accept, Careful: true}); asked {
		return said.OK
	}
	if a.poster != nil {
		a.poster.BringToFront()
	}
	answer := make(chan bool, 1)
	dlg := a.app.Dialog.Question().SetTitle(c.Title).SetMessage(c.Message)
	dlg.AddButton("Cancel").SetAsDefault().SetAsCancel().OnClick(func() { answer <- false })
	dlg.AddButton(c.Accept).OnClick(func() { answer <- true })
	dlg.Show()
	select {
	case ok := <-answer:
		return ok
	case <-time.After(10 * time.Minute):
		return false
	}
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
	return a.installAppExtension(appext.InstallRequest{Kind: appext.InstallZip, Location: path})
}

// InstallAppExtensionFromURL downloads and installs an extension zip over
// https (a GitHub repository or branch page is taken as its archive).
func (a *App) InstallAppExtensionFromURL(rawURL string) map[string]any {
	rawURL = strings.TrimSpace(rawURL)
	if rawURL == "" {
		return map[string]any{"ok": false, "error": "Need an https URL."}
	}
	return a.installAppExtension(appext.InstallRequest{Kind: appext.InstallURL, Location: rawURL})
}

// InstallAppExtensionFromFolder installs an unpacked extension directory.
// link runs it from where it is instead of copying it.
func (a *App) InstallAppExtensionFromFolder(folder string, link bool) map[string]any {
	folder = strings.TrimSpace(folder)
	if folder == "" {
		return map[string]any{"ok": false, "error": "Choose an extension folder."}
	}
	return a.installAppExtension(appext.InstallRequest{Kind: appext.InstallFolder, Location: folder, Link: link})
}

// InstallAppExtensionFromCatalog installs a catalog extension by folder.
func (a *App) InstallAppExtensionFromCatalog(folder string) map[string]any {
	return a.installAppExtension(appext.InstallRequest{Kind: appext.InstallCatalog, Location: strings.TrimSpace(folder)})
}

// UpdateAppExtension moves a catalog install to the catalog's copy now.
func (a *App) UpdateAppExtension(id string) map[string]any {
	if a.appext == nil {
		return map[string]any{"ok": false, "error": "Extensions are not ready."}
	}
	return appextInstallResult(a.appext.Update(id))
}

// ListAppExtensionCatalog is the extension catalog on GitHub.
func (a *App) ListAppExtensionCatalog(fresh bool) appext.CatalogList {
	if a.appext == nil {
		return appext.CatalogList{Entries: []appext.CatalogEntry{}, Error: "Extensions are not ready."}
	}
	list := a.appext.Catalog(fresh)
	if list.Entries == nil {
		list.Entries = []appext.CatalogEntry{}
	}
	return list
}

// AppExtensionReadme is an installed extension's README (kind "installed",
// key = id) or a catalog one's (kind "catalog", key = folder); "" if none.
func (a *App) AppExtensionReadme(kind, key string) string {
	if a.appext == nil {
		return ""
	}
	text, _ := a.appext.Readme(kind, key)
	return text
}

// SetAppExtensionAutoUpdate turns catalog updates on or off for one install.
func (a *App) SetAppExtensionAutoUpdate(id string, on bool) {
	if a.appext != nil {
		a.appext.SetAutoUpdate(id, on)
	}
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

// handleExtensionLink opens an extension on the Extensions page, or installs
// one a link names (the dialog says a link is asking) and then opens it.
func (a *App) handleExtensionLink(id, installURL string) bool {
	if installURL == "" {
		if id == "" {
			return false
		}
		a.emit("deeplink:extension", map[string]any{"id": id})
		_ = a.ShowNamedWindow(appwin.Main)
		return true
	}
	// Off the caller's thread: the install waits on a native dialog.
	go func() {
		res := a.installAppExtension(appext.InstallRequest{
			Kind: appext.InstallURL, Location: installURL, Origin: appext.OriginLink,
		})
		if ok, _ := res["ok"].(bool); !ok {
			msg, _ := res["error"].(string)
			a.emitToMain("appext:toast", map[string]any{"message": "Couldn't install the extension", "description": msg, "tone": "error"})
			return
		}
		if ext, ok := res["extension"].(*appext.Info); ok && ext != nil {
			a.emit("deeplink:extension", map[string]any{"id": ext.ID})
			_ = a.ShowNamedWindow(appwin.Main)
		}
	}()
	return true
}

// AppExtensionLineNote is an extension's note for the line the cursor is on
// in the file viewer (contributes.editor.lineNotes); nil when none writes one.
func (a *App) AppExtensionLineNote(projectID, path string, line int, version int64) *appext.LineNote {
	if a.appext == nil {
		return nil
	}
	return a.appext.LineNote(appext.LineNoteRequest{ProjectID: projectID, Path: path, Line: line, Version: version})
}
