package appext

import (
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// InstallKind is zip, folder, url, or catalog.
type InstallKind string

const (
	InstallZip     InstallKind = "zip"
	InstallFolder  InstallKind = "folder"
	InstallURL     InstallKind = "url"
	InstallCatalog InstallKind = "catalog"
)

// InstallRequest names what to install and who asked.
type InstallRequest struct {
	Kind InstallKind `json:"kind"`
	// Location is a path, an https URL, or a catalog folder name.
	Location string `json:"location"`
	// Link runs a folder from where it is instead of copying it.
	Link   bool          `json:"link,omitempty"`
	Origin InstallOrigin `json:"origin,omitempty"`
}

// InstallResult is the outcome of Install. Installed is false when the user
// declined (or nothing was picked).
type InstallResult struct {
	OK        bool   `json:"ok"`
	Installed bool   `json:"installed"`
	Error     string `json:"error,omitempty"`
	Extension *Info  `json:"extension"`
}

// Manager owns extension lifecycle: load, workers, host API, asset server.
type Manager struct {
	dataDir   string
	persist   Persistence
	registry  *Registry
	host      *Host
	workers   *Workers
	server    *Server
	cb        HostCallbacks
	catalog   *Catalog
	OnChanged func([]Info)
	// Confirm asks the user before every install that isn't an auto-update.
	// nil declines everything.
	Confirm func(ConsentRequest) bool
	// OnPageEvent hears news for extensions' pages. extensionIDs are the
	// ones allowed to hear it; the UI posts it to their frames.
	OnPageEvent func(extensionIDs []string, name string, payload any)
	// OnPaused hears every extension being held off at once, or let go.
	OnPaused func()

	startup *startupCheck
	// heldAtStart: this launch held extensions off itself, and the user
	// hasn't been told yet.
	heldAtStart bool

	mu         sync.Mutex
	installing sync.Mutex
	started    bool
	stopAuto   chan struct{}
}

// NewManager builds a manager. Call Start before use.
func NewManager(dataDir string, persist Persistence, cb HostCallbacks) (*Manager, error) {
	if err := EnsureDirs(dataDir); err != nil {
		return nil, err
	}
	reg := NewRegistry(persist)
	m := &Manager{
		dataDir:  dataDir,
		persist:  reg.persist,
		registry: reg,
		cb:       cb,
		server:   NewServer(reg),
		catalog:  NewCatalog(),
		startup:  newStartupCheck(dataDir),
	}
	m.server.catalogImage = m.catalog.Image
	host := NewHost(reg, dataDir, cb, nil)
	workers, err := NewWorkers(reg, DataDir(dataDir), host.CallHost)
	if err != nil {
		return nil, err
	}
	host.workers = workers
	m.host = host
	m.workers = workers
	// A script's views.post and a settings change are news for that
	// extension's own pages alone.
	host.SetPostHandler(m.postToPages)
	workers.onPost = m.postToPages
	workers.onState = m.notifyChanged
	workers.asking = host.asking
	return m, nil
}

func (m *Manager) postToPages(extensionID, name string, payload any) {
	if m.OnPageEvent != nil && m.registry.Active(extensionID) != nil {
		m.OnPageEvent([]string{extensionID}, name, payload)
	}
}

func (m *Manager) notifyChanged() {
	if m.OnChanged != nil {
		m.OnChanged(m.registry.ListInfo())
	}
}

// Start extracts builtins, syncs records, loads extensions, starts the asset server.
func (m *Manager) Start() error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.started {
		return nil
	}
	if _, err := ExtractBuiltins(m.dataDir, BuiltinsFS); err != nil {
		return err
	}
	ClearStaging(m.dataDir)
	// Before anything of theirs loads. The user is told once the window is up.
	if m.startup.begin(m.anyRuns()) {
		m.heldAtStart = true
		m.setPausedLocked(true)
	}
	if err := m.server.Start(); err != nil {
		return err
	}
	m.syncBuiltinsLocked()
	for _, rec := range m.persist.ListRecords() {
		m.loadLocked(rec.ID)
	}
	m.started = true
	m.notifyChanged()
	m.startAutoUpdates()
	return nil
}

// Stop shuts down workers and the asset server.
func (m *Manager) Stop() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.startup.end()
	if m.workers != nil {
		m.workers.StopAll()
	}
	if m.host != nil {
		m.host.FlushStorage()
	}
	m.server.Stop()
	if m.stopAuto != nil {
		close(m.stopAuto)
		m.stopAuto = nil
	}
	m.started = false
}

// DirOf resolves an extension's on-disk directory for its id and source.
func (m *Manager) DirOf(id string, source Source) string {
	return m.dirOf(id, source)
}

func (m *Manager) dirOf(id string, source Source) string {
	switch source.Kind {
	case "link":
		return source.Location
	case "builtin":
		return filepath.Join(BuiltinDir(m.dataDir, ""), source.Location)
	case "user", "url":
		return filepath.Join(ExtensionsDir(m.dataDir), id)
	default:
		return filepath.Join(ExtensionsDir(m.dataDir), id)
	}
}

// syncBuiltinsLocked keeps installs from the bundled copy running from it,
// so a new version of the app moves them along (or drops one it no longer
// ships). Nothing is installed here: the catalog is opt-in. Grants don't
// move: one that now asks for more waits in pending for approval.
func (m *Manager) syncBuiltinsLocked() {
	root := BuiltinDir(m.dataDir, "")
	entries, _ := os.ReadDir(root)
	shipped := map[string]string{}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		manifest, err := ReadManifest(filepath.Join(root, e.Name()))
		if err != nil {
			continue
		}
		shipped[manifest.ID] = e.Name()
	}
	for _, rec := range m.persist.ListRecords() {
		if rec.Source.Kind != "builtin" {
			continue
		}
		folder, ok := shipped[rec.ID]
		if !ok {
			m.persist.RemoveRecord(rec.ID)
			m.registry.Delete(rec.ID)
		} else if folder != rec.Source.Location {
			m.persist.UpdateRecord(rec.ID, func(r *Record) {
				r.Source = Source{Kind: "builtin", Location: folder}
			})
		}
	}
}

// SyncBuiltins refreshes builtin records from disk.
func (m *Manager) SyncBuiltins() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.syncBuiltinsLocked()
	m.notifyChanged()
}

func (m *Manager) loadLocked(id string) {
	rec := m.registry.recordOf(id)
	if rec == nil {
		return
	}
	before := m.registry.Get(id)
	if m.workers != nil {
		m.workers.Stop(id)
	}
	dir := m.dirOf(id, rec.Source)
	var manifest *Manifest
	var errText string
	mf, err := ReadManifest(dir)
	if err != nil {
		errText = err.Error()
	} else if mf.ID != id {
		errText = fmt.Sprintf("Its manifest now says the id is %q. Install it again to pick that up.", mf.ID)
	} else {
		manifest = &mf
	}
	logs := []LogLine{}
	rev := 1
	if before != nil {
		logs = before.Logs
		rev = before.Rev + 1
	}
	ext := &Loaded{
		ID:         id,
		Dir:        dir,
		Manifest:   manifest,
		Error:      errText,
		Rev:        rev,
		Background: "none",
		Logs:       logs,
	}
	m.registry.Set(ext)
	if errText != "" {
		m.registry.AppendLog(id, "error", errText)
	}
	if manifest != nil {
		for _, w := range manifest.Warnings {
			m.registry.AppendLog(id, "error", w)
		}
	}
	if rec.Enabled && manifest != nil && m.workers != nil {
		m.workers.Start(id)
	}
}

// List returns Info for every installed extension.
func (m *Manager) List() []Info {
	return m.registry.ListInfo()
}

// SetEnabled toggles an extension and starts/stops its worker.
func (m *Manager) SetEnabled(id string, enabled bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.registry.recordOf(id) == nil {
		return
	}
	m.persist.UpdateRecord(id, func(r *Record) { r.Enabled = enabled })
	if enabled {
		if m.workers != nil {
			m.workers.Start(id)
		}
	} else {
		if m.workers != nil {
			m.workers.Stop(id)
		}
		if ext := m.registry.Get(id); ext != nil {
			ext.Background = "none"
		}
		if m.cb != nil {
			m.cb.CloseExtensionWindows(id)
		}
	}
	m.notifyChanged()
}

// Reload re-reads the manifest and restarts the worker.
func (m *Manager) Reload(id string) *Info {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.registry.recordOf(id) == nil {
		return nil
	}
	if m.cb != nil {
		m.cb.CloseExtensionWindows(id)
	}
	m.loadLocked(id)
	m.notifyChanged()
	return m.registry.InfoOf(id)
}

// Approve grants everything the current manifest asks for, including background.
func (m *Manager) Approve(id string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	ext := m.registry.Get(id)
	if ext == nil || ext.Manifest == nil || m.registry.recordOf(id) == nil {
		return
	}
	caps := append([]string(nil), ext.Manifest.Capabilities...)
	hasMain := ext.Manifest.Main != ""
	m.persist.UpdateRecord(id, func(r *Record) {
		r.Granted = caps
		r.BackgroundGranted = hasMain
	})
	if m.registry.recordOf(id).Enabled && m.workers != nil {
		m.workers.Start(id)
	}
	m.notifyChanged()
}

// Install stages what the request names, asks the user (unless it is an
// auto-update of a catalog install), and commits it. One at a time: two
// installs of the same extension must not race for its folder.
func (m *Manager) Install(req InstallRequest) InstallResult {
	m.installing.Lock()
	defer m.installing.Unlock()

	loc := strings.TrimSpace(req.Location)
	if loc == "" {
		return InstallResult{OK: true}
	}
	origin := req.Origin
	if origin == "" {
		origin = OriginUser
	}

	var staged *Staged
	var source Source
	var root string
	var err error
	switch req.Kind {
	case InstallZip:
		staged, err = StageZip(m.dataDir, loc)
		source = Source{Kind: "zip", Location: loc}
	case InstallFolder:
		if req.Link {
			abs, absErr := filepath.Abs(loc)
			if absErr != nil {
				return InstallResult{Error: absErr.Error()}
			}
			root, err = ManifestRoot(abs)
			source = Source{Kind: "link", Location: root}
		} else {
			staged, err = StageFolder(m.dataDir, loc)
			source = Source{Kind: "folder", Location: loc}
		}
	case InstallURL:
		loc = InstallURLFor(loc)
		staged, err = StageURL(m.dataDir, loc)
		source = Source{Kind: "url", Location: loc}
	case InstallCatalog:
		if m.catalog == nil {
			return InstallResult{Error: "The catalog isn't available."}
		}
		var sha string
		staged, sha, err = m.catalog.Stage(m.dataDir, loc)
		source = Source{Kind: "catalog", Location: loc, Sha: sha}
	default:
		return InstallResult{Error: "Unknown install kind."}
	}
	if err != nil {
		return InstallResult{Error: err.Error()}
	}
	if staged != nil {
		defer staged.Discard()
		root = staged.Root
	}

	manifest, err := ReadManifest(root)
	if err != nil {
		return InstallResult{Error: err.Error()}
	}
	if manifest.Main != "" {
		if _, err := os.Stat(filepath.Join(root, manifest.Main)); err != nil {
			return InstallResult{Error: fmt.Sprintf("\"main\" points at %s, which isn't in the extension.", manifest.Main)}
		}
	}
	existing := m.registry.recordOf(manifest.ID)
	auto := origin == OriginAuto
	if auto {
		// Only ever an update to something the user installed from the catalog.
		if existing == nil || !AutoUpdates(*existing) {
			return InstallResult{OK: true}
		}
	} else {
		ask := ConsentRequest{Manifest: manifest, Source: source, Origin: origin, Replacing: existing != nil}
		if m.Confirm == nil || !m.Confirm(ask) {
			return InstallResult{OK: true}
		}
	}

	m.mu.Lock()
	defer m.mu.Unlock()
	if m.workers != nil {
		m.workers.Stop(manifest.ID)
	}
	if m.cb != nil {
		m.cb.CloseExtensionWindows(manifest.ID)
	}
	if staged != nil {
		if _, err := CommitStaged(m.dataDir, staged, manifest.ID); err != nil {
			return InstallResult{Error: err.Error()}
		}
	} else if existing != nil && ownsCopy(existing.Source) {
		// Was a copy, now linked: the copy is no longer what runs.
		_ = UninstallDir(m.dataDir, manifest.ID)
	}
	// The dialog listed everything in the manifest, so that is what was
	// agreed. An update nobody was asked about keeps what was agreed
	// before: anything new waits in pending for Approve.
	rec := Record{
		ID:                manifest.ID,
		Enabled:           true,
		Source:            source,
		InstalledAt:       time.Now().UnixMilli(),
		Granted:           append([]string(nil), manifest.Capabilities...),
		BackgroundGranted: manifest.Main != "",
	}
	if existing != nil {
		rec.AutoUpdate = existing.AutoUpdate
		if auto {
			rec.Enabled = existing.Enabled
			rec.Granted = append([]string(nil), existing.Granted...)
			rec.BackgroundGranted = existing.BackgroundGranted
		}
	}
	m.persist.PutRecord(rec)
	m.loadLocked(manifest.ID)
	if auto {
		m.registry.AppendLog(manifest.ID, "info", fmt.Sprintf("Updated to %s.", manifest.Version))
	}
	m.notifyChanged()
	return InstallResult{OK: true, Installed: true, Extension: m.registry.InfoOf(manifest.ID)}
}

// ownsCopy reports whether the install's folder is the app's own copy
// (under extensions/<id>), so removing the install removes it.
func ownsCopy(s Source) bool {
	return s.Kind != "link" && s.Kind != "builtin"
}

// Uninstall removes an installed extension. A linked one's folder is its
// author's and a builtin's is the app's: neither is deleted.
func (m *Manager) Uninstall(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	rec := m.registry.recordOf(id)
	if rec == nil {
		return nil
	}
	if m.workers != nil {
		m.workers.Stop(id)
	}
	if m.cb != nil {
		m.cb.CloseExtensionWindows(id)
	}
	m.registry.Delete(id)
	m.persist.RemoveRecord(id)
	if ownsCopy(rec.Source) {
		_ = UninstallDir(m.dataDir, id)
	}
	if m.host != nil {
		m.host.DropStorage(id)
	}
	m.notifyChanged()
	return nil
}

// AgentTool describes an extension tool exposed to agents.
type AgentTool struct {
	ExtensionID string         `json:"extensionId"`
	Name        string         `json:"name"`
	ToolName    string         `json:"toolName"` // control-plane name: ext_<id>_<name>
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema,omitempty"`
}

// ListAgentTools returns tools from enabled extensions that hold agent:tools
// and whose script is up and answers them.
func (m *Manager) ListAgentTools() []AgentTool {
	if m == nil {
		return nil
	}
	out := []AgentTool{}
	for _, ext := range m.registry.All() {
		if m.registry.Active(ext.ID) == nil || !m.registry.HasGrant(ext.ID, "agent:tools") {
			continue
		}
		worker := m.registry.WorkerOf(ext.ID)
		if worker == nil {
			continue
		}
		for _, tool := range ext.Manifest.Contributes.Tools {
			if !worker.Answers(tool.Name) {
				continue
			}
			out = append(out, AgentTool{
				ExtensionID: ext.ID,
				Name:        tool.Name,
				ToolName:    AgentToolName(ext.ID, tool.Name),
				Description: tool.Description,
				InputSchema: tool.InputSchema,
			})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ToolName < out[j].ToolName })
	return out
}

// RunAgentTool asks an extension's script to run a contributed tool. from is
// the session whose agent called it.
func (m *Manager) RunAgentTool(toolName string, args any, from ToolCaller) (any, error) {
	extID, name, ok := ParseAgentToolName(toolName)
	if !ok {
		return nil, fmt.Errorf("Unknown extension tool %q.", toolName)
	}
	if m.registry.Active(extID) == nil {
		return nil, fmt.Errorf("This extension is switched off.")
	}
	if !m.registry.HasGrant(extID, "agent:tools") {
		return nil, fmt.Errorf("That extension was not granted agent tools.")
	}
	return m.workers.Request(extID, map[string]any{
		"type":    "tool",
		"name":    name,
		"args":    args,
		"context": from,
	}, ToolTimeout)
}

// AgentToolName builds the control-plane tool name for an extension tool.
func AgentToolName(extensionID, toolName string) string {
	id := strings.ReplaceAll(extensionID, "-", "_")
	return "ext_" + id + "__" + toolName
}

// ParseAgentToolName splits ext_<extensionId>__<toolName>.
func ParseAgentToolName(toolName string) (extensionID, name string, ok bool) {
	toolName = strings.TrimSpace(toolName)
	if !strings.HasPrefix(toolName, "ext_") {
		return "", "", false
	}
	rest := strings.TrimPrefix(toolName, "ext_")
	idPart, name, found := strings.Cut(rest, "__")
	if !found || idPart == "" || name == "" {
		return "", "", false
	}
	extensionID = strings.ReplaceAll(idPart, "_", "-")
	return extensionID, name, true
}

// Call runs a host method for an extension (from a page or other bridge).
func (m *Manager) Call(extensionID, method string, params any) (any, error) {
	return m.host.CallHost(extensionID, method, params)
}

// EmitEvent sends news to every active extension that holds needs (empty =
// all): its script directly, its pages by way of OnPageEvent.
func (m *Manager) EmitEvent(name string, payload any, needs string) {
	ids := m.listeners(needs)
	if len(ids) == 0 {
		return
	}
	if m.workers != nil {
		for _, id := range ids {
			m.workers.Emit(id, name, payload)
		}
	}
	if m.OnPageEvent != nil {
		m.OnPageEvent(ids, name, payload)
	}
}

// HasListeners reports whether any active extension holds needs, so callers
// can skip building a payload nobody hears.
func (m *Manager) HasListeners(needs string) bool {
	return len(m.listeners(needs)) > 0
}

func (m *Manager) listeners(needs string) []string {
	if m == nil {
		return nil
	}
	var ids []string
	for _, ext := range m.registry.All() {
		if m.registry.Active(ext.ID) == nil {
			continue
		}
		if needs != "" && !m.registry.HasGrant(ext.ID, needs) {
			continue
		}
		ids = append(ids, ext.ID)
	}
	return ids
}

// WindowEvents are what only the app's window knows; it reports them for
// background scripts.
var WindowEvents = map[string]bool{"theme.changed": true, "window.visibility": true}

// EmitFromWindow passes a window-only event on to every running script.
func (m *Manager) EmitFromWindow(name string, payload any) {
	if !WindowEvents[name] || m.workers == nil {
		return
	}
	for _, id := range m.listeners("") {
		m.workers.Emit(id, name, payload)
	}
}

// AssetBase returns the local asset server BaseURL and token.
func (m *Manager) AssetBase() AssetInfo {
	return m.server.Info()
}

// Logs returns background log lines for an extension.
func (m *Manager) Logs(id string) []LogLine {
	ext := m.registry.Get(id)
	if ext == nil {
		return nil
	}
	return append([]LogLine(nil), ext.Logs...)
}

// RunCommand asks a background script to run a contributed command.
func (m *Manager) RunCommand(extensionID, commandID string, args any) (any, error) {
	if m.registry.Active(extensionID) == nil {
		return nil, fmt.Errorf("This extension is switched off.")
	}
	if m.workers != nil {
		return m.workers.Request(extensionID, map[string]any{
			"type": "command",
			"id":   commandID,
			"args": args,
		}, CommandTimeout)
	}
	return nil, fmt.Errorf("This extension has no background script running.")
}

// Registry exposes the in-memory registry (for tests / advanced wiring).
func (m *Manager) Registry() *Registry { return m.registry }

// Host exposes the host API dispatcher.
func (m *Manager) Host() *Host { return m.host }
