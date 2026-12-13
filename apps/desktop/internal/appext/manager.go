package appext

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// InstallKind is zip, folder, or url.
type InstallKind string

const (
	InstallZip    InstallKind = "zip"
	InstallFolder InstallKind = "folder"
	InstallURL    InstallKind = "url"
)

// InstallResult is the outcome of Install.
type InstallResult struct {
	OK        bool   `json:"ok"`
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
	OnChanged func([]Info)

	mu         sync.Mutex
	installing sync.Mutex
	started    bool
}

// NewManager builds a manager. Call Start before use.
func NewManager(dataDir string, persist Persistence, cb HostCallbacks) (*Manager, error) {
	if err := EnsureDirs(dataDir); err != nil {
		return nil, err
	}
	reg := NewRegistry(persist)
	m := &Manager{
		dataDir:  dataDir,
		persist:  persist,
		registry: reg,
		cb:       cb,
		server:   NewServer(reg),
	}
	host := NewHost(reg, dataDir, cb, nil)
	workers, err := NewWorkers(reg, DataDir(dataDir), host.CallHost)
	if err != nil {
		return nil, err
	}
	host.workers = workers
	m.host = host
	m.workers = workers
	return m, nil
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
	if err := m.server.Start(); err != nil {
		return err
	}
	m.syncBuiltinsLocked()
	for _, rec := range m.persist.ListRecords() {
		m.loadLocked(rec.ID)
	}
	m.started = true
	m.notifyChanged()
	return nil
}

// Stop shuts down workers and the asset server.
func (m *Manager) Stop() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.workers != nil {
		m.workers.StopAll()
	}
	if m.host != nil {
		m.host.FlushStorage()
	}
	m.server.Stop()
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

func (m *Manager) syncBuiltinsLocked() {
	root := BuiltinDir(m.dataDir, "")
	entries, err := os.ReadDir(root)
	if err != nil {
		return
	}
	shipped := map[string]struct{}{}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		folder := e.Name()
		manifest, err := ReadManifest(filepath.Join(root, folder))
		if err != nil {
			continue
		}
		shipped[manifest.ID] = struct{}{}
		rec := m.registry.recordOf(manifest.ID)
		if rec == nil {
			m.persist.PutRecord(Record{
				ID:                manifest.ID,
				Enabled:           true,
				Source:            Source{Kind: "builtin", Location: folder},
				InstalledAt:       time.Now().UnixMilli(),
				Granted:           append([]string(nil), manifest.Capabilities...),
				BackgroundGranted: true,
			})
		} else if rec.Source.Kind == "builtin" {
			m.persist.UpdateRecord(manifest.ID, func(r *Record) {
				r.Source = Source{Kind: "builtin", Location: folder}
				r.Granted = append([]string(nil), manifest.Capabilities...)
				r.BackgroundGranted = true
			})
		}
	}
	for _, rec := range m.persist.ListRecords() {
		if rec.Source.Kind == "builtin" {
			if _, ok := shipped[rec.ID]; !ok {
				m.persist.RemoveRecord(rec.ID)
				m.registry.Delete(rec.ID)
			}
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

// Install stages a zip or folder path (already chosen by the UI) and commits it.
func (m *Manager) Install(kind InstallKind, path string) InstallResult {
	m.installing.Lock()
	defer m.installing.Unlock()

	path = strings.TrimSpace(path)
	if path == "" {
		return InstallResult{OK: true}
	}

	var staged *Staged
	var err error
	sourceLoc := path
	switch kind {
	case InstallZip:
		staged, err = StageZip(m.dataDir, path)
	case InstallFolder:
		staged, err = StageFolder(m.dataDir, path)
	case InstallURL:
		staged, err = StageURL(m.dataDir, path)
		sourceLoc = path
	default:
		return InstallResult{OK: false, Error: "Unknown install kind."}
	}
	if err != nil {
		return InstallResult{OK: false, Error: err.Error()}
	}
	defer staged.Discard()

	manifest, err := ReadManifest(staged.Root)
	if err != nil {
		return InstallResult{OK: false, Error: err.Error()}
	}
	if manifest.Main != "" {
		if _, err := os.Stat(filepath.Join(staged.Root, manifest.Main)); err != nil {
			return InstallResult{OK: false, Error: fmt.Sprintf("\"main\" points at %s, which isn't in the extension.", manifest.Main)}
		}
	}
	existing := m.registry.recordOf(manifest.ID)
	if existing != nil && existing.Source.Kind == "builtin" {
		return InstallResult{OK: false, Error: fmt.Sprintf("%q is the id of an extension that comes with the app. Give yours another.", manifest.ID)}
	}

	m.mu.Lock()
	defer m.mu.Unlock()
	if m.workers != nil {
		m.workers.Stop(manifest.ID)
	}
	if _, err := CommitStaged(m.dataDir, staged, manifest.ID); err != nil {
		return InstallResult{OK: false, Error: err.Error()}
	}
	sourceKind := "user"
	if kind == InstallURL {
		sourceKind = "url"
	}
	m.persist.PutRecord(Record{
		ID:                manifest.ID,
		Enabled:           true,
		Source:            Source{Kind: sourceKind, Location: sourceLoc},
		InstalledAt:       time.Now().UnixMilli(),
		Granted:           append([]string(nil), manifest.Capabilities...),
		BackgroundGranted: manifest.Main != "",
	})
	m.loadLocked(manifest.ID)
	m.notifyChanged()
	return InstallResult{OK: true, Extension: m.registry.InfoOf(manifest.ID)}
}

// Uninstall removes a user-installed extension.
func (m *Manager) Uninstall(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	rec := m.registry.recordOf(id)
	if rec == nil {
		return nil
	}
	if rec.Source.Kind == "builtin" {
		return fmt.Errorf("This extension comes with the app. It can be switched off, not removed.")
	}
	if m.workers != nil {
		m.workers.Stop(id)
	}
	if m.cb != nil {
		m.cb.CloseExtensionWindows(id)
	}
	m.registry.Delete(id)
	m.persist.RemoveRecord(id)
	if rec.Source.Kind != "link" {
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

// ListAgentTools returns tools from enabled extensions that hold agent:tools.
func (m *Manager) ListAgentTools() []AgentTool {
	if m == nil {
		return nil
	}
	out := []AgentTool{}
	for _, ext := range m.registry.All() {
		if m.registry.Active(ext.ID) == nil || ext.Manifest == nil {
			continue
		}
		if !m.registry.HasGrant(ext.ID, "agent:tools") {
			continue
		}
		for _, tool := range ext.Manifest.Contributes.Tools {
			out = append(out, AgentTool{
				ExtensionID: ext.ID,
				Name:        tool.Name,
				ToolName:    AgentToolName(ext.ID, tool.Name),
				Description: tool.Description,
				InputSchema: tool.InputSchema,
			})
		}
	}
	return out
}

// RunAgentTool asks an extension worker to run a contributed tool.
func (m *Manager) RunAgentTool(toolName string, args any) (any, error) {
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
	if m.workers == nil {
		return nil, fmt.Errorf("This extension has no background script running.")
	}
	return m.workers.Request(extID, map[string]any{
		"type": "tool",
		"name": name,
		"args": args,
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

// EmitEvent fans an event to workers that hold the required grant (empty = all active).
func (m *Manager) EmitEvent(name string, payload any, needs string) {
	for _, ext := range m.registry.All() {
		if m.registry.Active(ext.ID) == nil {
			continue
		}
		if needs != "" && !m.registry.HasGrant(ext.ID, needs) {
			continue
		}
		if m.workers != nil {
			m.workers.Emit(ext.ID, name, payload)
		}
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
