package machines

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"sync"
	"time"

	"qterm/internal/hostlink"
)

// Every call the app's windows make passes Route, which finds by what it is
// about whether it is for this computer or a machine. Neither the windows nor
// the app's own code has to know where a session runs.

// hereCalls are about the app's own windows and settings, whatever they name.
var hereCalls = map[string]bool{
	"SaveLayout": true, "GetLayout": true, "SaveActiveScope": true, "SaveUIPrefs": true, "SaveBarLayout": true,
	"SetFocusedSession": true, "HandOverText": true, "TakeHandedText": true, "OpenTabInMain": true,
	"OpenPanelWindow": true, "KeepTabsForRestart": true, "SetUnsavedWork": true, "UnsavedIn": true,
	"UnsavedApplied": true, "ApplyUnsaved": true, "StashPrompt": true, "SaveSnippets": true,
	"MoveProjectToGroup": true, "ReorderProjectGroups": true, "HandleDeepLink": true,
}

// herePrefixes are features that are only this computer's for now.
var herePrefixes = []string{"Browser", "AppExtension", "CallAppExtension", "EmitAppExtension", "Notch", "Machine"}

// shownHere open something in another app on this computer's screen.
var shownHere = map[string]bool{"OpenInFinder": true, "OpenInIDE": true, "FsReveal": true}

// splitCalls take a list with things of several places in it, by which of
// their arguments it is. Each place is asked about its own.
var splitCalls = map[string]int{"ReorderProjects": 0, "DeleteSessionsWithHistory": 0, "SearchScrollback": 1}

// makers are calls after which the machine has a session or project more, which
// has to be known here before anything can be asked of it.
var makers = []string{"Create", "Add", "Resume", "Fork", "Handoff", "Unarchive", "Promote", "Show", "Run", "Submit", "SignIn", "StartChatShellRun", "Restart"}

// typing is what the user types into a terminal there.
var typing = map[string]bool{"WriteSessionBytes": true}

// callWithin bounds a call. Some wait on git or a slow agent to start.
const callWithin = 5 * time.Minute

// Local says what is left for this computer to do of a call.
type Local struct {
	// Args are what to call it with here.
	Args []json.RawMessage
	// Skip is set when it has nothing to do with this computer.
	Skip bool
}

// Any reports whether there are machines at all. Without, no call is looked at.
func (m *Manager) Any() bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return len(m.machines) > 0
}

// Route sends a call to the machine it is for. Without one, handled is false.
func (m *Manager) Route(ctx context.Context, method string, args []json.RawMessage) (result json.RawMessage, handled bool, err error) {
	if hereCalls[method] || slices.ContainsFunc(herePrefixes, func(p string) bool { return strings.HasPrefix(method, p) }) {
		return nil, false, nil
	}
	if _, split := splitCalls[method]; split {
		return nil, false, nil
	}
	mc := m.about(args)
	if mc == nil {
		return nil, false, nil
	}
	if shownHere[method] {
		return nil, true, errors.New("That is on " + mc.name() + ", so it can't be opened on this computer.")
	}
	result, err = mc.call(ctx, method, args)
	return result, true, err
}

// Concerns reports whether a call has to do with the machines at all. Most
// haven't, and are left to go the shortest way.
func (m *Manager) Concerns(method string, args []json.RawMessage) bool {
	if _, split := splitCalls[method]; split || lists[method] {
		return true
	}
	return !hereCalls[method] && m.about(args) != nil
}

// about is the machine anything in args is on.
func (m *Manager) about(args []json.RawMessage) *machine {
	all := m.all()
	for _, raw := range args {
		if len(raw) < 3 || (raw[0] != '"' && raw[0] != '{' && raw[0] != '[') {
			continue
		}
		if raw[0] == '"' {
			// Ids and paths are short: what is longer is text.
			if len(raw) > 4096 {
				continue
			}
			var s string
			if json.Unmarshal(raw, &s) == nil {
				if mc := ownerOf(all, s); mc != nil {
					return mc
				}
			}
			continue
		}
		v, ok := decode(raw)
		if !ok {
			continue
		}
		var found *machine
		eachString(v, func(_, s string) string {
			if found == nil && len(s) < 4096 {
				found = ownerOf(all, s)
			}
			return s
		})
		if found != nil {
			return found
		}
	}
	return nil
}

func ownerOf(all []*machine, s string) *machine {
	for _, mc := range all {
		if mc.owns(s) {
			return mc
		}
	}
	return nil
}

// owns reports whether s is a name for something on the machine: a path, its
// home, a session, a project, or one of a project's checkouts.
func (mc *machine) owns(s string) bool {
	if s == "" {
		return false
	}
	if mc.own(s) {
		return true
	}
	id, _, _ := strings.Cut(s, ":")
	mc.mu.Lock()
	defer mc.mu.Unlock()
	return mc.ids[id]
}

// Owner is the id of the machine a session or project is on, "" for this computer.
func (m *Manager) Owner(id string) string {
	if mc := ownerOf(m.all(), id); mc != nil {
		return mc.id
	}
	return ""
}

// NameOf is the name of the machine a session or project is on.
func (m *Manager) NameOf(id string) string {
	if mc := ownerOf(m.all(), id); mc != nil {
		return mc.name()
	}
	return ""
}

func (mc *machine) call(ctx context.Context, method string, args []json.RawMessage) (json.RawMessage, error) {
	client, err := mc.connected()
	if err != nil {
		return nil, err
	}
	if typing[method] {
		// The next key waits for this one: for it to be on its way is enough.
		_, err := client.Start(method, args...)
		return nil, mc.sayLost(err)
	}
	ctx, cancel := context.WithTimeout(ctx, callWithin)
	defer cancel()
	raw, err := client.Call(ctx, method, mc.argsBack(method, args)...)
	if err != nil {
		return nil, mc.sayLost(err)
	}
	if slices.ContainsFunc(makers, func(p string) bool { return strings.HasPrefix(method, p) }) {
		mc.reload()
	}
	return mc.answer(method, raw), nil
}

func (mc *machine) sayLost(err error) error {
	if errors.Is(err, hostlink.ErrGone) {
		return errors.New("The connection to " + mc.name() + " was lost. What runs there goes on.")
	}
	return err
}

func (mc *machine) name() string {
	mc.mu.Lock()
	defer mc.mu.Unlock()
	return mc.state.Name
}

// Ask calls a method on a machine by its id.
func (m *Manager) Ask(ctx context.Context, id, method string, args ...any) (json.RawMessage, error) {
	mc := m.find(id)
	if mc == nil {
		return nil, errUnknown
	}
	raw := make([]json.RawMessage, len(args))
	for i, a := range args {
		b, err := json.Marshal(a)
		if err != nil {
			return nil, err
		}
		raw[i] = b
	}
	return mc.call(ctx, method, raw)
}

// Split asks each machine about its own part of a list, and gives what is left
// of the call for this computer. ok is false for a call that isn't split.
func (m *Manager) Split(ctx context.Context, method string, args []json.RawMessage) (answers []json.RawMessage, rest Local, ok bool, err error) {
	at, split := splitCalls[method]
	if !split || at >= len(args) {
		return nil, Local{}, false, nil
	}
	var items []string
	if json.Unmarshal(args[at], &items) != nil {
		return nil, Local{}, false, nil
	}
	all := m.all()
	parts := map[*machine][]string{}
	here := []string{}
	for _, item := range items {
		if mc := ownerOf(all, item); mc != nil {
			parts[mc] = append(parts[mc], item)
		} else {
			here = append(here, item)
		}
	}
	with := func(list []string) []json.RawMessage {
		out := slices.Clone(args)
		out[at], _ = json.Marshal(list)
		return out
	}
	var firstErr error
	for _, mc := range all {
		if len(parts[mc]) == 0 {
			continue
		}
		raw, callErr := mc.call(ctx, method, with(parts[mc]))
		if callErr == nil {
			answers = append(answers, raw)
		} else if firstErr == nil {
			firstErr = callErr
		}
	}
	skip := len(here) == 0 && len(items) > 0
	if skip && len(answers) == 0 && firstErr != nil && method != "SearchScrollback" {
		return nil, Local{}, true, firstErr
	}
	return answers, Local{Args: with(here), Skip: skip}, true, nil
}

// lists are the calls Together adds to.
var lists = map[string]bool{
	"ListSessions": true, "ListArchivedSessions": true, "ListProjects": true, "SessionActivity": true,
	"ListProjectGroups": true, "ProjectWorktrees": true, "QuickEntryWorktrees": true,
	"WorktreeReview": true,
}

// Together adds what the machines have to what this computer answers a call
// that lists everything. ok is false for any other call.
func (m *Manager) Together(ctx context.Context, method string, here json.RawMessage) (json.RawMessage, bool) {
	switch method {
	case "ListSessions", "ListArchivedSessions", "ListProjects", "SessionActivity", "ListProjectGroups":
		var out []json.RawMessage
		_ = json.Unmarshal(here, &out)
		for _, mc := range m.all() {
			out = append(out, mc.list(method)...)
		}
		return marshalList(out), true
	case "ProjectWorktrees", "QuickEntryWorktrees":
		out := map[string]json.RawMessage{}
		_ = json.Unmarshal(here, &out)
		// One slow machine doesn't hold the rest up.
		for _, answer := range m.askAll(ctx, method, 4*time.Second) {
			var theirs map[string]json.RawMessage
			if json.Unmarshal(answer, &theirs) != nil {
				continue
			}
			for id, list := range theirs {
				if id != "home" {
					out[id] = list
				}
			}
		}
		raw, _ := json.Marshal(out)
		return raw, true
	case "WorktreeReview":
		// Git is asked a lot for this one.
		return Join(append([]json.RawMessage{here}, m.askAll(ctx, method, 30*time.Second)...)...), true
	}
	return nil, false
}

// askAll asks every machine that can be reached the same, at once. One that
// doesn't answer in time is left out.
func (m *Manager) askAll(ctx context.Context, method string, within time.Duration) []json.RawMessage {
	var mu sync.Mutex
	var asked sync.WaitGroup
	var answers []json.RawMessage
	ctx, cancel := context.WithTimeout(ctx, within)
	defer cancel()
	for _, mc := range m.all() {
		client, err := mc.connected()
		if err != nil {
			continue
		}
		asked.Go(func() {
			raw, err := client.Call(ctx, method)
			if err != nil {
				return
			}
			mu.Lock()
			defer mu.Unlock()
			answers = append(answers, mc.answer(method, raw))
		})
	}
	asked.Wait()
	return answers
}

func marshalList(list []json.RawMessage) json.RawMessage {
	if list == nil {
		list = []json.RawMessage{}
	}
	raw, _ := json.Marshal(list)
	return raw
}

// Join puts lists answered by several places together.
func Join(lists ...json.RawMessage) json.RawMessage {
	out := []json.RawMessage{}
	for _, raw := range lists {
		var items []json.RawMessage
		if json.Unmarshal(raw, &items) == nil {
			out = append(out, items...)
		}
	}
	return marshalList(out)
}

func (mc *machine) list(method string) []json.RawMessage {
	mc.mu.Lock()
	defer mc.mu.Unlock()
	switch method {
	case "ListSessions":
		return mc.lists.Sessions
	case "ListArchivedSessions":
		return mc.lists.Archived
	case "ListProjects":
		return mc.lists.Projects
	case "ListProjectGroups":
		raw, _ := json.Marshal(map[string]any{"id": GroupID(mc.id), "name": mc.state.Name, "createdAt": mc.meta.AddedAt, "machine": mc.id})
		return []json.RawMessage{raw}
	case "SessionActivity":
		// Out of reach, nobody knows what its agents are doing.
		if mc.client == nil {
			return nil
		}
		out := make([]json.RawMessage, 0, len(mc.active))
		for _, raw := range mc.active {
			out = append(out, raw)
		}
		return out
	}
	return nil
}

// reload reads the machine's lists again. False when it didn't answer at all.
func (mc *machine) reload() (answered bool) {
	client, err := mc.connected()
	if err != nil {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	calls := []string{"ListSessions", "ListArchivedSessions", "ListProjects", "SessionActivity"}
	waits := make([]func(context.Context) (json.RawMessage, error), len(calls))
	for i, method := range calls {
		if waits[i], err = client.Start(method); err != nil {
			return false
		}
	}
	got := make([][]json.RawMessage, len(calls))
	for i, method := range calls {
		raw, err := waits[i](ctx)
		if err != nil || json.Unmarshal(mc.answer(method, raw), &got[i]) != nil {
			return false
		}
	}
	lists := listed{Sessions: mc.tag(got[0], false), Archived: mc.tag(got[1], false), Projects: mc.tag(got[2], true)}
	// Its home is a place to work too, for what belongs to no project.
	mc.mu.Lock()
	home, name := mc.home, mc.state.Name
	mc.mu.Unlock()
	at, _ := json.Marshal(map[string]any{
		"id": mc.names.home(), "name": "Home on " + name, "path": mc.path(home), "addedAt": mc.meta.AddedAt,
		"color": "#94a3b8", "groupId": GroupID(mc.id), "machine": mc.id,
	})
	lists.Projects = append(lists.Projects, at)
	mc.keepLists(lists)

	active := map[string]json.RawMessage{}
	for _, raw := range got[3] {
		if id := sessionOf(raw); id != "" {
			active[id] = raw
		}
	}
	mc.mu.Lock()
	mc.active = active
	mc.mu.Unlock()
	mc.saveLists(lists)
	mc.m.opts.Event("projects:changed", nil)
	mc.m.opts.Event("sessions:changed", nil)
	return true
}

// tag says of each item which machine it is on.
func (mc *machine) tag(list []json.RawMessage, grouped bool) []json.RawMessage {
	out := make([]json.RawMessage, 0, len(list))
	for _, raw := range list {
		var item map[string]json.RawMessage
		if json.Unmarshal(raw, &item) != nil {
			continue
		}
		item["machine"], _ = json.Marshal(mc.id)
		if grouped {
			item["groupId"], _ = json.Marshal(GroupID(mc.id))
		}
		if tagged, err := json.Marshal(item); err == nil {
			out = append(out, tagged)
		}
	}
	return out
}

func sessionOf(raw json.RawMessage) string {
	var at struct {
		SessionID string `json:"sessionId"`
	}
	_ = json.Unmarshal(raw, &at)
	return at.SessionID
}

// passedOn are the events a machine may raise here. It gets no say over the
// app's own windows, settings or dialogs.
var passedOn = map[string]bool{
	hostlink.PtyDataEvent: true, hostlink.PtyBehindEvent: true, "pty:exit": true,
	"chat:event": true, "chat:approval": true, "chat:commands": true, "chat:context": true, "chat:models": true,
	"chat:shell-output": true, "chat:shell-exit": true,
	"session:activity": true, "session:renamed": true, "session:command": true,
	"projects:removed": true, "sessions:archived-changed": true,
	"fs:changed": true, "lsp:status": true, "lsp:diagnostics": true,
	NewsEvent: true,
}

// AgentsEvent says what agents a machine has may have changed, by its id.
const AgentsEvent = "machine:agents"

// NewsEvent is something a machine would tell the user of, to be told here.
const NewsEvent = "host:news"

// asIs are passed on untouched: they name nothing but sessions, and there are
// a great many of them.
var asIs = map[string]bool{hostlink.PtyDataEvent: true, hostlink.PtyBehindEvent: true, "pty:exit": true, "chat:shell-output": true}

func (mc *machine) onEvent(name string, data json.RawMessage) {
	switch name {
	case "sessions:changed", "projects:changed":
		// Said again here once the lists are read, which is when it is true.
		mc.refresh.ask()
		return
	case "sessions:archived-changed":
		mc.refresh.ask()
	case "agent-installs:changed", "providers:changed", "providers:update-changed", "agent-accounts:changed", "shared-mcp:changed", "settings:changed":
		id, _ := json.Marshal(mc.id)
		mc.m.opts.Event(AgentsEvent, id)
		return
	case "session:activity":
		if id := sessionOf(data); id != "" {
			mc.mu.Lock()
			mc.active[id] = data
			mc.mu.Unlock()
		}
	}
	if !passedOn[name] {
		return
	}
	if !asIs[name] {
		data = mc.answer(name, data)
	}
	mc.m.opts.Event(name, data)
}

// refresher runs something again for every time it was asked while running, but
// only once for all of them.
type refresher struct {
	run func()

	mu      sync.Mutex
	running bool
	again   bool
}

func (r *refresher) ask() {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.running {
		r.again = true
		return
	}
	r.running = true
	go func() {
		for {
			r.run()
			r.mu.Lock()
			if !r.again {
				r.running = false
				r.mu.Unlock()
				return
			}
			r.again = false
			r.mu.Unlock()
		}
	}()
}
