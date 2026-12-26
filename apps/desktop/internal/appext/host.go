package appext

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"qterm/internal/fsx"
	"qterm/internal/keepawake"
	"runtime"
	"slices"
	"strings"
	"sync"
	"time"
)

// HostError is a user-facing host API failure.
type HostError struct {
	Message string
}

func (e *HostError) Error() string { return e.Message }

func hostFail(format string, args ...any) error {
	return &HostError{Message: fmt.Sprintf(format, args...)}
}

type hostParams map[string]any

func (p hostParams) str(key string, max int) (string, error) {
	v, ok := p[key]
	if !ok {
		return "", hostFail("%q must be a non-empty string.", key)
	}
	s, ok := v.(string)
	if !ok || strings.TrimSpace(s) == "" {
		return "", hostFail("%q must be a non-empty string.", key)
	}
	s = strings.TrimSpace(s)
	if len(s) > max {
		s = s[:max]
	}
	return s, nil
}

func (p hostParams) optStr(key string, max int) string {
	v, ok := p[key]
	if !ok {
		return ""
	}
	s, ok := v.(string)
	if !ok || strings.TrimSpace(s) == "" {
		return ""
	}
	s = strings.TrimSpace(s)
	if len(s) > max {
		s = s[:max]
	}
	return s
}

// Host dispatches extension host API calls with capability checks.
type Host struct {
	registry  *Registry
	dataDir   string
	cb        HostCallbacks
	workers   *Workers
	onPost    func(extensionID, name string, payload any)
	methodMap map[string]hostMethod

	storesMu    sync.Mutex
	stores      map[string]map[string]any
	writeTimers map[string]*time.Timer
}

// NewHost builds a host API dispatcher.
func NewHost(registry *Registry, dataDir string, cb HostCallbacks, workers *Workers) *Host {
	h := &Host{
		registry:    registry,
		dataDir:     dataDir,
		cb:          cb,
		workers:     workers,
		stores:      map[string]map[string]any{},
		writeTimers: map[string]*time.Timer{},
	}
	h.methodMap = h.methods()
	return h
}

// SetPostHandler receives views.post fan-out from workers (optional).
func (h *Host) SetPostHandler(fn func(extensionID, name string, payload any)) {
	h.onPost = fn
}

func (h *Host) storagePath(id string) string {
	return filepath.Join(DataDir(h.dataDir), id+".json")
}

// storageOfLocked returns the storage map for id. Caller must hold h.storesMu.
func (h *Host) storageOfLocked(id string) map[string]any {
	if held, ok := h.stores[id]; ok {
		return held
	}
	data := map[string]any{}
	raw, err := os.ReadFile(h.storagePath(id))
	if err == nil {
		var parsed any
		if json.Unmarshal(raw, &parsed) == nil {
			if obj, ok := parsed.(map[string]any); ok {
				data = obj
			}
		}
	}
	h.stores[id] = data
	return data
}

func (h *Host) scheduleWriteLocked(id string) {
	if t := h.writeTimers[id]; t != nil {
		t.Stop()
	}
	h.writeTimers[id] = time.AfterFunc(300*time.Millisecond, func() {
		h.flushOne(id)
	})
}

func (h *Host) flushOne(id string) {
	h.storesMu.Lock()
	data := h.stores[id]
	delete(h.writeTimers, id)
	var raw []byte
	var err error
	if data != nil {
		raw, err = json.Marshal(data)
	}
	h.storesMu.Unlock()
	if data == nil || err != nil {
		return
	}
	_ = fsx.WriteFileAtomic(h.storagePath(id), raw, 0o644)
}

// FlushStorage writes pending storage files.
func (h *Host) FlushStorage() {
	h.storesMu.Lock()
	ids := make([]string, 0, len(h.writeTimers))
	for id, t := range h.writeTimers {
		t.Stop()
		ids = append(ids, id)
	}
	h.writeTimers = map[string]*time.Timer{}
	h.storesMu.Unlock()
	for _, id := range ids {
		h.flushOne(id)
	}
}

// DropStorage removes an extension's storage file.
func (h *Host) DropStorage(id string) {
	h.storesMu.Lock()
	if t := h.writeTimers[id]; t != nil {
		t.Stop()
		delete(h.writeTimers, id)
	}
	delete(h.stores, id)
	h.storesMu.Unlock()
	_ = os.Remove(h.storagePath(id))
}

func (h *Host) declaredSettings(id string) []Setting {
	ext := h.registry.Active(id)
	if ext == nil || ext.Manifest == nil {
		return nil
	}
	return ext.Manifest.Contributes.Settings
}

func (h *Host) extensionSettings(id string) map[string]any {
	h.storesMu.Lock()
	stored, _ := h.storageOfLocked(id)[SettingsStorageKey].(map[string]any)
	out := map[string]any{}
	for _, s := range h.declaredSettings(id) {
		if stored != nil {
			if v, ok := stored[s.Key]; ok {
				out[s.Key] = v
				continue
			}
		}
		out[s.Key] = s.Default
	}
	h.storesMu.Unlock()
	return out
}

func (h *Host) setSetting(id, key string, value any) error {
	setting := Setting{}
	found := false
	for _, s := range h.declaredSettings(id) {
		if s.Key == key {
			setting = s
			found = true
			break
		}
	}
	if !found {
		return hostFail("The extension has no setting %q.", key)
	}
	fits := false
	switch setting.Type {
	case "boolean":
		_, fits = value.(bool)
	case "number":
		_, fits = value.(float64)
	case "string":
		s, ok := value.(string)
		fits = ok && len(s) <= 4000
	case "select":
		s, ok := value.(string)
		if ok {
			for _, o := range setting.Options {
				if o.Value == s {
					fits = true
					break
				}
			}
		}
	}
	if !fits {
		return hostFail("That isn't a value %q can hold.", key)
	}
	h.storesMu.Lock()
	data := h.storageOfLocked(id)
	cur, _ := data[SettingsStorageKey].(map[string]any)
	next := map[string]any{}
	for k, v := range cur {
		next[k] = v
	}
	next[key] = value
	data[SettingsStorageKey] = next
	h.scheduleWriteLocked(id)
	h.storesMu.Unlock()

	values := h.extensionSettings(id)
	if h.workers != nil {
		h.workers.Emit(id, "settings.changed", values)
	}
	if h.onPost != nil {
		h.onPost(id, "settings.changed", values)
	}
	return nil
}

func (h *Host) askUI(id, action string, params map[string]any) (any, error) {
	if h.cb == nil {
		return nil, hostFail("The app is not ready.")
	}
	if err := h.cb.UIRequest(id, action, params); err != nil {
		return nil, err
	}
	return map[string]any{"ok": true}, nil
}

func (h *Host) projectPath(projectID string) (string, error) {
	if h.cb == nil {
		return "", hostFail("The app is not ready.")
	}
	return h.cb.ProjectPath(projectID)
}

type hostMethod struct {
	needs string
	run   func(extensionID string, params hostParams) (any, error)
}

func (h *Host) methods() map[string]hostMethod {
	return map[string]hostMethod{
		"extension.info": {run: func(id string, _ hostParams) (any, error) {
			ext := h.registry.Active(id)
			if ext == nil || ext.Manifest == nil {
				return nil, hostFail("This extension is switched off.")
			}
			return map[string]any{
				"id":           id,
				"name":         ext.Manifest.Name,
				"version":      ext.Manifest.Version,
				"capabilities": h.registry.GrantsOf(id),
			}, nil
		}},
		"app.info": {run: func(_ string, _ hostParams) (any, error) {
			name, version := "Qterm", ""
			if h.cb != nil {
				name = h.cb.AppName()
				version = h.cb.AppVersion()
			}
			return map[string]any{"name": name, "version": version, "platform": runtime.GOOS}, nil
		}},
		"storage.get": {run: func(id string, params hostParams) (any, error) {
			key, err := params.str("key", 200)
			if err != nil {
				return nil, err
			}
			if key == SettingsStorageKey {
				return nil, nil
			}
			h.storesMu.Lock()
			v, ok := h.storageOfLocked(id)[key]
			h.storesMu.Unlock()
			if !ok {
				return nil, nil
			}
			return v, nil
		}},
		"storage.all": {run: func(id string, _ hostParams) (any, error) {
			h.storesMu.Lock()
			data := h.storageOfLocked(id)
			out := make(map[string]any, len(data))
			for k, v := range data {
				if k == SettingsStorageKey {
					continue
				}
				out[k] = v
			}
			h.storesMu.Unlock()
			return out, nil
		}},
		"storage.set": {run: func(id string, params hostParams) (any, error) {
			key, err := params.str("key", 200)
			if err != nil {
				return nil, err
			}
			if key == SettingsStorageKey {
				return nil, hostFail("That key is the app's own. Use settings.set.")
			}
			h.storesMu.Lock()
			data := h.storageOfLocked(id)
			before, had := data[key]
			data[key] = params["value"]
			raw, _ := json.Marshal(data)
			if len(raw) > MaxStorageBytes {
				if had {
					data[key] = before
				} else {
					delete(data, key)
				}
				h.storesMu.Unlock()
				return nil, hostFail("The extension's storage is full (5 MB).")
			}
			h.scheduleWriteLocked(id)
			h.storesMu.Unlock()
			return map[string]any{"ok": true}, nil
		}},
		"storage.delete": {run: func(id string, params hostParams) (any, error) {
			key, err := params.str("key", 200)
			if err != nil {
				return nil, err
			}
			h.storesMu.Lock()
			delete(h.storageOfLocked(id), key)
			h.scheduleWriteLocked(id)
			h.storesMu.Unlock()
			return map[string]any{"ok": true}, nil
		}},
		"settings.all": {run: func(id string, _ hostParams) (any, error) {
			return h.extensionSettings(id), nil
		}},
		"settings.get": {run: func(id string, params hostParams) (any, error) {
			key, err := params.str("key", 64)
			if err != nil {
				return nil, err
			}
			return h.extensionSettings(id)[key], nil
		}},
		"settings.set": {run: func(id string, params hostParams) (any, error) {
			key, err := params.str("key", 64)
			if err != nil {
				return nil, err
			}
			if err := h.setSetting(id, key, params["value"]); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"worker.request": {run: func(id string, params hostParams) (any, error) {
			name, err := params.str("name", 120)
			if err != nil {
				return nil, err
			}
			if h.workers == nil {
				return nil, hostFail("This extension has no background script running.")
			}
			return h.workers.Request(id, map[string]any{"type": "request", "name": name, "payload": params["payload"]}, CommandTimeout)
		}},
		"ui.setLabel": {run: func(id string, params hostParams) (any, error) {
			item, err := params.str("item", 64)
			if err != nil {
				return nil, err
			}
			text := ""
			if s, ok := params["text"].(string); ok {
				text = s
				if len(text) > 32 {
					text = text[:32]
				}
			}
			var segments []any
			if arr, ok := params["segments"].([]any); ok {
				for i, s := range arr {
					if i >= 4 {
						break
					}
					obj, ok := s.(map[string]any)
					if !ok {
						continue
					}
					seg := map[string]any{}
					if t, ok := obj["text"].(string); ok {
						if len(t) > 8 {
							t = t[:8]
						}
						seg["text"] = t
					}
					if t, ok := obj["tone"].(string); ok {
						seg["tone"] = t
					}
					segments = append(segments, seg)
				}
			}
			return h.askUI(id, "setLabel", map[string]any{
				"item": item, "text": text, "tone": params.optStr("tone", 20), "segments": segments,
			})
		}},
		"ui.setVisible": {run: func(id string, params hostParams) (any, error) {
			item, err := params.str("item", 64)
			if err != nil {
				return nil, err
			}
			visible := params["visible"] != false
			return h.askUI(id, "setVisible", map[string]any{"item": item, "visible": visible})
		}},
		"ui.closePopover": {run: func(id string, params hostParams) (any, error) {
			item, err := params.str("item", 64)
			if err != nil {
				return nil, err
			}
			return h.askUI(id, "closePopover", map[string]any{"item": item})
		}},
		"ui.revealSession": {needs: "workspace:read", run: func(_ string, params hostParams) (any, error) {
			sessionID, err := params.str("sessionId", 64)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.RevealSession(sessionID); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"ui.toast": {run: func(id string, params hostParams) (any, error) {
			message, err := params.str("message", 300)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.NotifyToast(id, message, params.optStr("description", 600), params.optStr("tone", 20)); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"ui.openWindow": {run: func(id string, params hostParams) (any, error) {
			windowID, err := params.str("window", 64)
			if err != nil {
				return nil, err
			}
			ext := h.registry.Active(id)
			if ext == nil || ext.Manifest == nil {
				return nil, hostFail("This extension is switched off.")
			}
			found := false
			for _, w := range ext.Manifest.Contributes.Windows {
				if w.ID == windowID {
					found = true
					break
				}
			}
			if !found {
				return nil, hostFail("The extension has no window %q.", windowID)
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.OpenExtensionWindow(id, windowID); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"ui.closeWindow": {run: func(id string, params hostParams) (any, error) {
			windowID, err := params.str("window", 64)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.CloseExtensionWindow(id, windowID); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"ui.openPanel": {run: func(id string, params hostParams) (any, error) {
			panel, err := params.str("panel", 64)
			if err != nil {
				return nil, err
			}
			ext := h.registry.Active(id)
			if ext == nil || ext.Manifest == nil {
				return nil, hostFail("This extension is switched off.")
			}
			found := false
			for _, p := range ext.Manifest.Contributes.Panels {
				if p.ID == panel {
					found = true
					break
				}
			}
			if !found {
				return nil, hostFail("The extension has no panel %q.", panel)
			}
			return h.askUI(id, "openPanel", map[string]any{"panel": panel})
		}},
		"ui.openDialog": {run: func(id string, params hostParams) (any, error) {
			dialog, err := params.str("dialog", 64)
			if err != nil {
				return nil, err
			}
			ext := h.registry.Active(id)
			if ext == nil || ext.Manifest == nil {
				return nil, hostFail("This extension is switched off.")
			}
			found := false
			for _, d := range ext.Manifest.Contributes.Dialogs {
				if d.ID == dialog {
					found = true
					break
				}
			}
			if !found {
				return nil, hostFail("The extension has no dialog %q.", dialog)
			}
			return h.askUI(id, "openDialog", map[string]any{"dialog": dialog})
		}},
		"ui.closeDialog": {run: func(id string, params hostParams) (any, error) {
			dialog := params.optStr("dialog", 64)
			return h.askUI(id, "closeDialog", map[string]any{"dialog": dialog})
		}},
		"ui.setTheme": {run: func(id string, params hostParams) (any, error) {
			theme, err := params.str("theme", 64)
			if err != nil {
				return nil, err
			}
			return h.askUI(id, "setTheme", map[string]any{"theme": theme})
		}},
		"ui.setBadge": {run: func(id string, params hostParams) (any, error) {
			item, err := params.str("item", 64)
			if err != nil {
				return nil, err
			}
			return h.askUI(id, "setBadge", map[string]any{
				"item": item, "badge": params["badge"], "count": params["count"],
			})
		}},
		"ui.showSidebar": {run: func(id string, params hostParams) (any, error) {
			view := params.optStr("view", 64)
			return h.askUI(id, "showSidebar", map[string]any{"view": view})
		}},
		"ui.setSidebar": {run: func(id string, params hostParams) (any, error) {
			return h.askUI(id, "setSidebar", map[string]any{
				"view": params.optStr("view", 64), "visible": params["visible"] != false,
			})
		}},
		"ui.insertInComposer": {run: func(id string, params hostParams) (any, error) {
			text, err := params.str("text", 20_000)
			if err != nil {
				return nil, err
			}
			return h.askUI(id, "insertInComposer", map[string]any{"text": text})
		}},
		"ui.openSettings": {run: func(id string, params hostParams) (any, error) {
			page := params.optStr("page", 64)
			if page == "" {
				page = "extensions"
			}
			return h.askUI(id, "openSettings", map[string]any{"page": page})
		}},
		"ui.openFile": {run: func(id string, params hostParams) (any, error) {
			path, err := params.str("path", 1000)
			if err != nil {
				return nil, err
			}
			return h.askUI(id, "openFile", map[string]any{
				"path": path, "projectId": params.optStr("projectId", 64),
			})
		}},
		"ui.revealTerminal": {run: func(id string, params hostParams) (any, error) {
			sessionID := params.optStr("sessionId", 64)
			return h.askUI(id, "revealTerminal", map[string]any{"sessionId": sessionID})
		}},
		"ui.confirm": {run: func(id string, params hostParams) (any, error) {
			message, err := params.str("message", 600)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.UIAsk(id, "confirm", map[string]any{
				"message": message,
				"title":   params.optStr("title", 80),
				"ok":      params.optStr("ok", 40),
				"cancel":  params.optStr("cancel", 40),
			})
		}},
		"ui.prompt": {run: func(id string, params hostParams) (any, error) {
			message, err := params.str("message", 600)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.UIAsk(id, "prompt", map[string]any{
				"message":     message,
				"title":       params.optStr("title", 80),
				"placeholder": params.optStr("placeholder", 200),
				"value":       params.optStr("value", 4000),
			})
		}},
		"ui.showMenu": {run: func(id string, params hostParams) (any, error) {
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.UIAsk(id, "showMenu", map[string]any{
				"items": params["items"],
				"x":     params["x"],
				"y":     params["y"],
			})
		}},
		"activity.get": {needs: "workspace:read", run: func(_ string, _ hostParams) (any, error) {
			return ActivityFromCallbacks(h.cb), nil
		}},
		// archived: true lists the archived ones instead.
		"sessions.list": {needs: "workspace:read", run: func(_ string, params hostParams) (any, error) {
			out := []SessionInfo{}
			if h.cb == nil {
				return out, nil
			}
			archived := params["archived"] == true
			for _, s := range h.cb.ListSessions(params.optStr("projectId", 64)) {
				if s.Archived == archived {
					out = append(out, s)
				}
			}
			return out, nil
		}},
		"sessions.get": {needs: "workspace:read", run: func(_ string, params hostParams) (any, error) {
			return h.sessionOrFail(params)
		}},
		// background: true lists it under the extension, not with the user's
		// sessions, and archives it once its turn is done.
		"sessions.create": {needs: "sessions:control", run: func(id string, params hostParams) (any, error) {
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			req, err := createRequestOf(id, params)
			if err != nil {
				return nil, err
			}
			return h.cb.CreateSession(req)
		}},
		// The agents a session can be started under, with each one's models,
		// effort levels and modes for sessions.create.
		"agents.list": {needs: "workspace:read", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return []AgentInfo{}, nil
			}
			return h.cb.ListAgents(), nil
		}},
		"sessions.prompt": {needs: "sessions:control", run: func(_ string, params hostParams) (any, error) {
			s, err := h.sessionOrFail(params)
			if err != nil {
				return nil, err
			}
			if err := refuseReadOnly(s, "send a prompt to"); err != nil {
				return nil, err
			}
			prompt, err := params.str("prompt", 100_000)
			if err != nil {
				return nil, err
			}
			if err := h.cb.PromptSession(s.ID, prompt); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"sessions.interrupt": {needs: "sessions:control", run: func(_ string, params hostParams) (any, error) {
			s, err := h.sessionOrFail(params)
			if err != nil {
				return nil, err
			}
			if err := refuseReadOnly(s, "interrupt"); err != nil {
				return nil, err
			}
			if err := h.cb.InterruptSession(s.ID); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"sessions.archive": {needs: "sessions:control", run: func(id string, params hostParams) (any, error) {
			s, err := h.ownSessionOrFail(id, params, "archive")
			if err != nil {
				return nil, err
			}
			if !s.Archived {
				if err := h.cb.ArchiveSession(s.ID); err != nil {
					return nil, err
				}
			}
			return map[string]any{"ok": true}, nil
		}},
		// Gone from the app, archived or not. The agent's own record of the
		// conversation stays on disk.
		"sessions.remove": {needs: "sessions:control", run: func(id string, params hostParams) (any, error) {
			s, err := h.ownSessionOrFail(id, params, "remove")
			if err != nil {
				return nil, err
			}
			if err := h.cb.RemoveSession(s.ID); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		// A fresh conversation in the same session; the next prompt starts it.
		"sessions.reset": {needs: "sessions:control", run: func(id string, params hostParams) (any, error) {
			s, err := h.ownSessionOrFail(id, params, "start over")
			if err != nil {
				return nil, err
			}
			if s.Archived {
				return nil, hostFail("%q is archived.", s.Name)
			}
			if err := h.cb.ResetSession(s.ID); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		// The MCP servers and connectors an agent loads in a project, and
		// whether each is reachable. The app's last check unless refresh.
		"connectors.status": {needs: "connectors:read", run: func(_ string, params hostParams) (any, error) {
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.ConnectorsStatus(params.optStr("projectId", 64), params.optStr("agent", 40), params["refresh"] == true)
		}},
		"workspace.projects": {needs: "workspace:read", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return []ProjectInfo{}, nil
			}
			return h.cb.ListProjects(), nil
		}},
		"workspace.active": {needs: "workspace:read", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return map[string]any{}, nil
			}
			return h.cb.ActiveWorkspace(), nil
		}},
		"projects.list": {needs: "workspace:read", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return []ProjectInfo{}, nil
			}
			return h.cb.ListProjects(), nil
		}},
		"chat.get": {needs: "chat:read", run: func(_ string, params hostParams) (any, error) {
			sessionID, err := params.str("sessionId", 64)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.GetChat(sessionID)
		}},
		"bots.list": {needs: "bots:read", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return []map[string]any{}, nil
			}
			return h.cb.ListBots(), nil
		}},
		"bots.express": {needs: "bots:control", run: func(_ string, params hostParams) (any, error) {
			botID, err := params.str("botId", 64)
			if err != nil {
				return nil, err
			}
			mood := params.optStr("mood", 40)
			var duration int64
			if n, ok := asInt(params["durationMs"]); ok {
				duration = int64(n)
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.ExpressBot(botID, mood, duration); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"git.status": {needs: "git:read", run: func(_ string, params hostParams) (any, error) {
			projectID, err := params.str("projectId", 64)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.GitStatus(projectID)
		}},
		"git.branches": {needs: "git:read", run: func(_ string, params hostParams) (any, error) {
			projectID, err := params.str("projectId", 64)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.GitBranches(projectID)
		}},
		// Who last changed each line of a file, as it is on disk. Null when
		// git has nothing on it.
		"git.blame": {needs: "git:read", run: func(_ string, params hostParams) (any, error) {
			projectID, err := params.str("projectId", 64)
			if err != nil {
				return nil, err
			}
			path, err := params.str("path", 1000)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.GitBlame(projectID, path)
		}},
		// One commit in full: message, author, time and changed files.
		"git.commit": {needs: "git:read", run: func(_ string, params hostParams) (any, error) {
			projectID, err := params.str("projectId", 64)
			if err != nil {
				return nil, err
			}
			hash, err := params.str("hash", 64)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.GitCommit(projectID, hash)
		}},
		// Has every file viewer ask again for line notes.
		"editor.refresh": {run: func(_ string, _ hostParams) (any, error) {
			if h.cb != nil {
				h.cb.RefreshEditor()
			}
			return map[string]any{"ok": true}, nil
		}},
		"files.list": {needs: "files:read", run: func(_ string, params hostParams) (any, error) {
			projectID, err := params.str("projectId", 64)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.ListFiles(projectID, params.optStr("path", 1000))
		}},
		"files.read": {needs: "files:read", run: func(_ string, params hostParams) (any, error) {
			projectID, err := params.str("projectId", 64)
			if err != nil {
				return nil, err
			}
			path, err := params.str("path", 1000)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.ReadFile(projectID, path)
		}},
		"files.write": {needs: "files:write", run: func(_ string, params hostParams) (any, error) {
			projectID, err := params.str("projectId", 64)
			if err != nil {
				return nil, err
			}
			path, err := params.str("path", 1000)
			if err != nil {
				return nil, err
			}
			content, ok := params["content"].(string)
			if !ok {
				return nil, hostFail("%q must be a string.", "content")
			}
			if len(content) > 2_000_000 {
				return nil, hostFail("That file is larger than 2 MB.")
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.WriteFile(projectID, path, content); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"system.usage": {needs: "system:read", run: func(_ string, params hostParams) (any, error) {
			return GetSystemUsage(params["breakdown"] == true), nil
		}},
		"usage.report": {needs: "usage:read", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return map[string]any{}, nil
			}
			return h.cb.UsageReport()
		}},
		"pullRequests.list": {needs: "pullRequests:read", run: func(_ string, params hostParams) (any, error) {
			projectID, err := params.str("projectId", 64)
			if err != nil {
				return nil, err
			}
			path, err := h.projectPath(projectID)
			if err != nil {
				return nil, err
			}
			state := "open"
			if params["state"] == "closed" {
				state = "closed"
			}
			return ListPullRequests(path, params.optStr("query", 200), state), nil
		}},
		"pullRequests.forBranch": {needs: "pullRequests:read", run: func(_ string, params hostParams) (any, error) {
			projectID, err := params.str("projectId", 64)
			if err != nil {
				return nil, err
			}
			path, err := h.projectPath(projectID)
			if err != nil {
				return nil, err
			}
			available, pr := PullRequestForBranch(path)
			return map[string]any{"available": available, "pr": pr}, nil
		}},
		// The one a commit came in with, in whatever state. Null when none.
		"pullRequests.forCommit": {needs: "pullRequests:read", run: func(_ string, params hostParams) (any, error) {
			projectID, err := params.str("projectId", 64)
			if err != nil {
				return nil, err
			}
			hash, err := params.str("hash", 64)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.PullRequestForCommit(projectID, hash)
		}},
		"pullRequests.linked": {needs: "pullRequests:read", run: func(_ string, params hostParams) (any, error) {
			projectID, err := params.str("projectId", 64)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return []LinkedPullRequest{}, nil
			}
			return h.cb.LinkedPullRequests(projectID)
		}},
		"pullRequests.open": {needs: "pullRequests:read", run: func(_ string, params hostParams) (any, error) {
			projectID, err := params.str("projectId", 64)
			if err != nil {
				return nil, err
			}
			num, ok := asInt(params["number"])
			if !ok || num <= 0 {
				return nil, hostFail("%q must be a pull request number.", "number")
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.OpenPullRequest(projectID, num); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		// One-level SDK proxy: qterm.system.keepAwake({ active? }) — omit active to read.
		"system.keepAwake": {needs: "system:control", run: func(_ string, params hostParams) (any, error) {
			if _, ok := params["active"]; ok {
				if err := h.setKeepAwake(keepAwakeModeOf(params["active"] == true, "")); err != nil {
					return nil, err
				}
			} else if _, ok := params["on"]; ok {
				if err := h.setKeepAwake(keepAwakeModeOf(params["on"] == true, "")); err != nil {
					return nil, err
				}
			}
			return map[string]any{"active": keepawake.Active()}, nil
		}},
		"keepAwake.get": {needs: "system:read", run: func(_ string, _ hostParams) (any, error) {
			return map[string]any{"active": keepawake.Active()}, nil
		}},
		"keepAwake.set": {needs: "system:control", run: func(_ string, params hostParams) (any, error) {
			on := params["active"] == true || params["on"] == true
			if err := h.setKeepAwake(keepAwakeModeOf(on, params.optStr("mode", 20))); err != nil {
				return nil, err
			}
			return map[string]any{"active": keepawake.Active()}, nil
		}},
		"notifications.show": {needs: "notifications", run: func(_ string, params hostParams) (any, error) {
			title, err := params.str("title", 120)
			if err != nil {
				return nil, err
			}
			body := params.optStr("body", 600)
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.ShowNotification(title, body); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"clipboard.readText": {needs: "clipboard", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			text, err := h.cb.ClipboardRead()
			if err != nil {
				return nil, err
			}
			return map[string]any{"text": text}, nil
		}},
		"clipboard.writeText": {needs: "clipboard", run: func(_ string, params hostParams) (any, error) {
			text, err := params.str("text", 200_000)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.ClipboardWrite(text); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"shell.openExternal": {needs: "shell:open", run: func(_ string, params hostParams) (any, error) {
			url, err := params.str("url", 2000)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.OpenURL(url); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"terminals.focused": {needs: "terminals:read", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return map[string]any{"sessionId": ""}, nil
			}
			return map[string]any{"sessionId": h.cb.FocusedSessionID()}, nil
		}},
		"terminals.list": {needs: "terminals:read", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return []map[string]any{}, nil
			}
			return h.cb.ListTerminals(), nil
		}},
		"terminals.create": {needs: "terminals:control", run: func(_ string, params hostParams) (any, error) {
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			return h.cb.CreateTerminal(params.optStr("name", 80), params.optStr("cwd", 1000))
		}},
		"terminals.read": {needs: "terminals:read", run: func(_ string, params hostParams) (any, error) {
			sessionID, err := params.str("sessionId", 64)
			if err != nil {
				return nil, err
			}
			maxBytes := 64_000
			if n, ok := asInt(params["maxBytes"]); ok && n > 0 {
				maxBytes = n
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			text, err := h.cb.ReadTerminal(sessionID, maxBytes)
			if err != nil {
				return nil, err
			}
			return map[string]any{"text": text}, nil
		}},
		"terminals.interrupt": {needs: "terminals:control", run: func(_ string, params hostParams) (any, error) {
			sessionID, err := params.str("sessionId", 64)
			if err != nil {
				return nil, err
			}
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if err := h.cb.InterruptTerminal(sessionID); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true}, nil
		}},
		"terminals.write": {needs: "terminals:control", run: func(_ string, params hostParams) (any, error) {
			text, err := params.str("text", 100_000)
			if err != nil {
				return nil, err
			}
			sessionID := params.optStr("sessionId", 64)
			if h.cb == nil {
				return nil, hostFail("The app is not ready.")
			}
			if sessionID == "" {
				sessionID = h.cb.FocusedSessionID()
			}
			if sessionID == "" {
				return nil, hostFail("No terminal is focused.")
			}
			if err := h.cb.WriteSession(sessionID, text); err != nil {
				return nil, err
			}
			return map[string]any{"ok": true, "sessionId": sessionID}, nil
		}},
	}
}

func (h *Host) sessionOrFail(params hostParams) (SessionInfo, error) {
	sessionID, err := params.str("sessionId", 64)
	if err != nil {
		return SessionInfo{}, err
	}
	if h.cb == nil {
		return SessionInfo{}, hostFail("The app is not ready.")
	}
	s, ok := h.cb.GetSession(sessionID)
	if !ok {
		return SessionInfo{}, hostFail("No session %q.", sessionID)
	}
	return s, nil
}

// ownSessionOrFail: archiving, removing and starting over are for sessions
// the extension started itself; the user's own are theirs.
func (h *Host) ownSessionOrFail(extensionID string, params hostParams, verb string) (SessionInfo, error) {
	s, err := h.sessionOrFail(params)
	if err != nil {
		return s, err
	}
	if s.ExtensionID != extensionID {
		return s, hostFail("%q wasn't started by this extension, so it can't %s it.", s.Name, verb)
	}
	return s, nil
}

// refuseReadOnly: an extension stands where the user does, so sessions only
// to be read are closed to it too.
func refuseReadOnly(s SessionInfo, verb string) error {
	if s.ReadOnly {
		return hostFail("%q is run by its lead or bot, so an extension can't %s it.", s.Name, verb)
	}
	return nil
}

// createRequestOf reads sessions.create's params. Model, effort and mode are
// a chat's, so asking for one asks for the chat view.
func createRequestOf(extensionID string, params hostParams) (CreateSessionRequest, error) {
	req := CreateSessionRequest{
		ExtensionID:    extensionID,
		ProjectID:      params.optStr("projectId", 64),
		Name:           params.optStr("name", 80),
		Cwd:            params.optStr("cwd", 1000),
		Agent:          params.optStr("agent", 40),
		View:           params.optStr("view", 20),
		Model:          params.optStr("model", 120),
		Effort:         params.optStr("effort", 40),
		PermissionMode: params.optStr("permissionMode", 40),
		Prompt:         params.optStr("prompt", 100_000),
		Reveal:         params["reveal"] != false,
		Background:     params["background"] == true,
	}
	if req.Agent == "" {
		// Older extensions name it adapterId.
		req.Agent = params.optStr("adapterId", 40)
	}
	if req.Agent == "plain" {
		return req, hostFail("%q is a shell, not an agent. terminals.create opens one.", "plain")
	}
	if req.View != "" && req.View != "chat" && req.View != "cli" {
		return req, hostFail("%q is %q or %q.", "view", "chat", "cli")
	}
	if req.PermissionMode != "" && !slices.Contains(PermissionModes, req.PermissionMode) {
		return req, hostFail("%q is one of %s.", "permissionMode", strings.Join(PermissionModes, ", "))
	}
	choices := req.Model != "" || req.Effort != "" || req.PermissionMode != ""
	if choices {
		if req.View == "cli" {
			return req, hostFail("%q, %q and %q need view %q.", "model", "effort", "permissionMode", "chat")
		}
		req.View = "chat"
	}
	if req.Background {
		req.Reveal = false
	}
	return req, nil
}

// CallHost runs a host method for an enabled extension.
func (h *Host) CallHost(extensionID, method string, params any) (any, error) {
	if h.registry.Active(extensionID) == nil {
		return nil, hostFail("This extension is switched off.")
	}
	methods := h.methodMap
	if methods == nil {
		methods = h.methods()
	}
	entry, ok := methods[method]
	if !ok {
		return nil, hostFail("The app has no %q.", method)
	}
	if entry.needs != "" && !h.registry.HasGrant(extensionID, entry.needs) {
		return nil, hostFail("%q needs the %q capability, which this extension wasn't granted.", method, entry.needs)
	}
	args := hostParams{}
	if params != nil {
		if m, ok := params.(map[string]any); ok {
			args = m
		}
	}
	return entry.run(extensionID, args)
}
