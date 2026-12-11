package appext

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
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
	registry *Registry
	dataDir  string
	cb       HostCallbacks
	workers  *Workers
	onPost   func(extensionID, name string, payload any)

	storesMu sync.Mutex
	stores   map[string]map[string]any
	writeTimers map[string]*time.Timer
}

// NewHost builds a host API dispatcher.
func NewHost(registry *Registry, dataDir string, cb HostCallbacks, workers *Workers) *Host {
	return &Host{
		registry:    registry,
		dataDir:     dataDir,
		cb:          cb,
		workers:     workers,
		stores:      map[string]map[string]any{},
		writeTimers: map[string]*time.Timer{},
	}
}

// SetPostHandler receives views.post fan-out from workers (optional).
func (h *Host) SetPostHandler(fn func(extensionID, name string, payload any)) {
	h.onPost = fn
}

func (h *Host) storagePath(id string) string {
	return filepath.Join(DataDir(h.dataDir), id+".json")
}

func (h *Host) storageOf(id string) map[string]any {
	h.storesMu.Lock()
	defer h.storesMu.Unlock()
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

func (h *Host) scheduleWrite(id string) {
	h.storesMu.Lock()
	defer h.storesMu.Unlock()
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
	h.storesMu.Unlock()
	if data == nil {
		return
	}
	_ = os.MkdirAll(DataDir(h.dataDir), 0o755)
	tmp := h.storagePath(id) + ".tmp"
	raw, err := json.Marshal(data)
	if err != nil {
		return
	}
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return
	}
	_ = os.Rename(tmp, h.storagePath(id))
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
	stored, _ := h.storageOf(id)[SettingsStorageKey].(map[string]any)
	if stored == nil {
		stored = map[string]any{}
	}
	out := map[string]any{}
	for _, s := range h.declaredSettings(id) {
		if v, ok := stored[s.Key]; ok {
			out[s.Key] = v
		} else {
			out[s.Key] = s.Default
		}
	}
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
	data := h.storageOf(id)
	cur, _ := data[SettingsStorageKey].(map[string]any)
	if cur == nil {
		cur = map[string]any{}
	}
	next := map[string]any{}
	for k, v := range cur {
		next[k] = v
	}
	next[key] = value
	data[SettingsStorageKey] = next
	h.scheduleWrite(id)
	if h.workers != nil {
		h.workers.Emit(id, "settings.changed", h.extensionSettings(id))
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
			v, ok := h.storageOf(id)[key]
			if !ok {
				return nil, nil
			}
			return v, nil
		}},
		"storage.all": {run: func(id string, _ hostParams) (any, error) {
			data := h.storageOf(id)
			out := map[string]any{}
			for k, v := range data {
				if k == SettingsStorageKey {
					continue
				}
				out[k] = v
			}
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
			data := h.storageOf(id)
			before, had := data[key]
			data[key] = params["value"]
			raw, _ := json.Marshal(data)
			if len(raw) > MaxStorageBytes {
				if had {
					data[key] = before
				} else {
					delete(data, key)
				}
				return nil, hostFail("The extension's storage is full (5 MB).")
			}
			h.scheduleWrite(id)
			return map[string]any{"ok": true}, nil
		}},
		"storage.delete": {run: func(id string, params hostParams) (any, error) {
			key, err := params.str("key", 200)
			if err != nil {
				return nil, err
			}
			delete(h.storageOf(id), key)
			h.scheduleWrite(id)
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
		// Single-window host: no undocked extension windows until a later Wails upgrade.
		"ui.openWindow": {run: func(_ string, _ hostParams) (any, error) {
			return nil, hostFail("Floating extension windows need a later Qterm update. Use a sidebar or title-bar popover instead.")
		}},
		"ui.closeWindow": {run: func(_ string, _ hostParams) (any, error) {
			return nil, hostFail("Floating extension windows need a later Qterm update. Use a sidebar or title-bar popover instead.")
		}},
		"activity.get": {needs: "workspace:read", run: func(_ string, _ hostParams) (any, error) {
			return ActivityFromCallbacks(h.cb), nil
		}},
		"sessions.list": {needs: "workspace:read", run: func(_ string, params hostParams) (any, error) {
			if h.cb == nil {
				return []SessionInfo{}, nil
			}
			return h.cb.ListSessions(params.optStr("projectId", 64)), nil
		}},
		"workspace.projects": {needs: "workspace:read", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return []ProjectInfo{}, nil
			}
			return h.cb.ListProjects(), nil
		}},
		"projects.list": {needs: "workspace:read", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return []ProjectInfo{}, nil
			}
			return h.cb.ListProjects(), nil
		}},
		"system.usage": {needs: "system:read", run: func(_ string, params hostParams) (any, error) {
			return GetSystemUsage(params["breakdown"] == true), nil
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
				if err := keepAwakeSet(params["active"] == true); err != nil {
					return nil, err
				}
			} else if _, ok := params["on"]; ok {
				if err := keepAwakeSet(params["on"] == true); err != nil {
					return nil, err
				}
			}
			return map[string]any{"active": keepAwakeActive()}, nil
		}},
		"terminals.focused": {needs: "terminals:read", run: func(_ string, _ hostParams) (any, error) {
			if h.cb == nil {
				return map[string]any{"sessionId": ""}, nil
			}
			return map[string]any{"sessionId": h.cb.FocusedSessionID()}, nil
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

// CallHost runs a host method for an enabled extension.
func (h *Host) CallHost(extensionID, method string, params any) (any, error) {
	if h.registry.Active(extensionID) == nil {
		return nil, hostFail("This extension is switched off.")
	}
	entry, ok := h.methods()[method]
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
