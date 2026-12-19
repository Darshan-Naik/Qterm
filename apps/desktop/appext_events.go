package main

import (
	"encoding/json"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/appext"
	"qterm/internal/chat"
	"qterm/internal/config"
)

// News for app extensions: what changed in the workspace, chats and agents,
// sent to every extension holding the grant that covers it.

// appextStateSeen is what the last look at the store found.
type appextStateSeen struct {
	sessions  map[string]string // agent session id → name
	terminals map[string]struct{}
	projects  map[string]struct{}
	jobs      map[string]string // bot job id → status
}

func appextSeenOf(cfg config.AppConfig) appextStateSeen {
	seen := appextStateSeen{
		sessions:  map[string]string{},
		terminals: map[string]struct{}{},
		projects:  map[string]struct{}{},
		jobs:      map[string]string{},
	}
	for _, s := range cfg.Sessions {
		if isAgentSessionMeta(s) {
			seen.sessions[s.ID] = s.Name
		} else {
			seen.terminals[s.ID] = struct{}{}
		}
	}
	for _, p := range cfg.Projects {
		seen.projects[p.ID] = struct{}{}
	}
	for _, j := range cfg.BotJobs {
		seen.jobs[j.ID] = j.Status
	}
	return seen
}

func isAgentSessionMeta(s config.SessionMeta) bool {
	return s.Kind == "agent" || s.AdapterID != "" || s.BotID != ""
}

// watchAppextState diffs the store after updates (coalesced, off the
// caller's goroutine) and emits created / renamed / removed news.
func (a *App) watchAppextState() {
	if a.store == nil {
		return
	}
	signal := make(chan struct{}, 1)
	a.store.SetOnUpdate(func() {
		select {
		case signal <- struct{}{}:
		default:
		}
	})
	go func() {
		seen := appextSeenOf(a.store.Get())
		for range signal {
			// Coalesce a burst of updates into one look.
			time.Sleep(60 * time.Millisecond)
			select {
			case <-signal:
			default:
			}
			if a.shuttingDown {
				return
			}
			cfg := a.store.Get()
			next := appextSeenOf(cfg)
			a.emitAppextStateDiff(cfg, seen, next)
			seen = next
		}
	}()
}

func (a *App) emitAppextStateDiff(cfg config.AppConfig, seen, next appextStateSeen) {
	m := a.appext
	if m == nil {
		return
	}
	if m.HasListeners("workspace:read") {
		cb := &appextCallbacks{app: a}
		for _, s := range cfg.Sessions {
			if !isAgentSessionMeta(s) {
				continue
			}
			name, had := seen.sessions[s.ID]
			if !had {
				m.EmitEvent("session.created", cb.describeSession(s), "workspace:read")
			} else if name != s.Name {
				m.EmitEvent("session.renamed", map[string]any{"sessionId": s.ID, "name": s.Name}, "workspace:read")
			}
		}
		for id := range seen.sessions {
			if _, ok := next.sessions[id]; !ok {
				m.EmitEvent("session.removed", map[string]any{"sessionId": id}, "workspace:read")
			}
		}
		for _, p := range cfg.Projects {
			if _, had := seen.projects[p.ID]; !had {
				m.EmitEvent("project.added", map[string]any{"id": p.ID, "name": p.Name, "path": p.Path}, "workspace:read")
			}
		}
		for id := range seen.projects {
			if _, ok := next.projects[id]; !ok {
				m.EmitEvent("project.removed", map[string]any{"id": id}, "workspace:read")
			}
		}
	}
	if m.HasListeners("terminals:read") {
		for _, s := range cfg.Sessions {
			if isAgentSessionMeta(s) {
				continue
			}
			if _, had := seen.terminals[s.ID]; !had {
				m.EmitEvent("terminal.created", map[string]any{"id": s.ID, "name": s.Name, "projectId": s.ProjectID}, "terminals:read")
			}
		}
		for id := range seen.terminals {
			if _, ok := next.terminals[id]; !ok {
				m.EmitEvent("terminal.removed", map[string]any{"id": id}, "terminals:read")
			}
		}
	}
	if m.HasListeners("bots:read") {
		for _, j := range cfg.BotJobs {
			if seen.jobs[j.ID] != j.Status {
				m.EmitEvent("bot.job", map[string]any{"id": j.ID, "botId": j.BotID, "title": j.Title, "status": j.Status}, "bots:read")
			}
		}
	}
}

// appextSessionState names where a session sits in the reported activity.
func appextSessionState(id string, input, done, running map[string]struct{}) string {
	if _, ok := input[id]; ok {
		return "waiting"
	}
	if _, ok := running[id]; ok {
		return "running"
	}
	if _, ok := done[id]; ok {
		return "done"
	}
	return "idle"
}

// emitAppextSessionStatus sends session.status for every session whose
// activity bucket moved.
func (a *App) emitAppextSessionStatus(before, after [3]map[string]struct{}) {
	if a.appext == nil || !a.appext.HasListeners("workspace:read") {
		return
	}
	ids := map[string]struct{}{}
	for _, set := range append(before[:], after[:]...) {
		for id := range set {
			ids[id] = struct{}{}
		}
	}
	for id := range ids {
		was := appextSessionState(id, before[0], before[1], before[2])
		now := appextSessionState(id, after[0], after[1], after[2])
		if was != now {
			a.appext.EmitEvent("session.status", map[string]any{"sessionId": id, "state": now}, "workspace:read")
		}
	}
}

// forwardChatEventToAppext passes a chat's growth and status to extensions.
// Snapshots are left out: chat.get returns the same thing on request.
func (a *App) forwardChatEventToAppext(ev chat.Event) {
	m := a.appext
	if m == nil {
		return
	}
	switch ev.Type {
	case "item":
		if ev.Item != nil && m.HasListeners("chat:read") {
			m.EmitEvent("chat.item", map[string]any{"sessionId": ev.SessionID, "item": ev.Item}, "chat:read")
		}
	case "cleared":
		// The whole conversation went: no single item id.
		if m.HasListeners("chat:read") {
			m.EmitEvent("chat.removed", map[string]any{"sessionId": ev.SessionID, "itemId": nil}, "chat:read")
		}
	case "working":
		if ev.Working != nil && m.HasListeners("workspace:read") {
			status := "idle"
			if *ev.Working {
				status = "working"
			}
			m.EmitEvent("chat.status", map[string]any{"sessionId": ev.SessionID, "status": status}, "workspace:read")
		}
	case "error":
		if m.HasListeners("workspace:read") {
			m.EmitEvent("chat.status", map[string]any{"sessionId": ev.SessionID, "status": "error"}, "workspace:read")
		}
	}
}

// forwardAgentEventToAppext passes an agent hook (state, tool) on.
func (a *App) forwardAgentEventToAppext(intent agentcli.Intent) {
	m := a.appext
	if m == nil || intent.Type != agentcli.IntentAnimate || !m.HasListeners("workspace:read") {
		return
	}
	sid := intent.TerminalID
	if sid == "" {
		sid = intent.SessionID
	}
	state, _ := intent.Payload["state"].(string)
	var tool any
	if t, ok := intent.Payload["tool"].(string); ok && t != "" {
		tool = t
	}
	m.EmitEvent("agent.event", map[string]any{
		"sessionId": sid, "event": state, "tool": tool, "ts": time.Now().UnixMilli(),
	}, "workspace:read")
}

// EmitAppExtensionEvent takes news only the window knows (theme.changed,
// window.visibility) for extensions' background scripts.
func (a *App) EmitAppExtensionEvent(name, payloadJSON string) {
	if a.appext == nil {
		return
	}
	name = strings.TrimSpace(name)
	if !appext.WindowEvents[name] {
		return
	}
	var payload any
	if strings.TrimSpace(payloadJSON) != "" {
		_ = json.Unmarshal([]byte(payloadJSON), &payload)
	}
	a.appext.EmitFromWindow(name, payload)
}
