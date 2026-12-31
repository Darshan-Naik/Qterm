package main

import (
	"encoding/json"
	"reflect"
	"strings"
	"sync"
	"time"

	"qterm/internal/activity"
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
			if !reflect.DeepEqual(seen, next) {
				a.refreshSessionNames() // the menu bar names sessions and counts bots' jobs
			}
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

// emitAppextSessionStatus tells extensions a session's bucket moved, or what
// it is doing within one.
func (a *App) emitAppextSessionStatus(c activity.Change) {
	if a.appext == nil || !a.appext.HasListeners("workspace:read") {
		return
	}
	if c.Before.Bucket() != c.After.Bucket() {
		a.appext.EmitEvent("session.status", map[string]any{
			"sessionId": c.After.SessionID, "state": string(c.After.Bucket()),
		}, "workspace:read")
	}
	if doing := appextDoing(c.After); doing != appextDoing(c.Before) {
		a.appext.EmitEvent("session.doing", map[string]any{
			"sessionId": c.After.SessionID, "doing": doing,
		}, "workspace:read")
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
			appextChats.saw(ev.SessionID, ev.Item.ID)
			m.EmitEvent("chat.item", map[string]any{"sessionId": ev.SessionID, "item": appextChatItem(*ev.Item)}, "chat:read")
		}
	case "state":
		// Items go (a rewind, a notice that no longer applies) by a new
		// snapshot that lacks them.
		if ev.State == nil {
			return
		}
		if !m.HasListeners("chat:read") {
			appextChats.forget(ev.SessionID)
			return
		}
		for _, id := range appextChats.gone(ev.SessionID, ev.State.Items) {
			m.EmitEvent("chat.removed", map[string]any{"sessionId": ev.SessionID, "itemId": id}, "chat:read")
		}
	case "cleared":
		appextChats.forget(ev.SessionID)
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

// chatItemsSeen is which items of each chat extensions have been told of, so
// they can be told which ones went.
type chatItemsSeen struct {
	mu    sync.Mutex
	chats map[string]map[string]struct{}
}

var appextChats = chatItemsSeen{chats: map[string]map[string]struct{}{}}

func (c *chatItemsSeen) saw(sessionID, itemID string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.chats[sessionID] == nil {
		c.chats[sessionID] = map[string]struct{}{}
	}
	c.chats[sessionID][itemID] = struct{}{}
}

// gone is what was in the chat before and isn't in items, which is what it
// holds from now on.
func (c *chatItemsSeen) gone(sessionID string, items []chat.Item) []string {
	next := make(map[string]struct{}, len(items))
	for _, item := range items {
		next[item.ID] = struct{}{}
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	var out []string
	for id := range c.chats[sessionID] {
		if _, ok := next[id]; !ok {
			out = append(out, id)
		}
	}
	c.chats[sessionID] = next
	return out
}

func (c *chatItemsSeen) forget(sessionID string) {
	c.mu.Lock()
	delete(c.chats, sessionID)
	c.mu.Unlock()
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
