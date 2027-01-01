package machines

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"qterm/internal/config"
	"qterm/internal/hostlink"
)

func sprint(v any) string { return fmt.Sprint(v) }

func arg(v any) json.RawMessage { raw, _ := json.Marshal(v); return raw }

// box is a far app, in a few of its calls.
type box struct{ got chan string }

func (b *box) ListSessions() []map[string]any {
	return []map[string]any{{"id": "s1", "projectId": "p1", "cwd": "/srv/api"}, {"id": "s2", "projectId": "", "cwd": "/home/me"}}
}
func (b *box) ListArchivedSessions() []map[string]any { return nil }
func (b *box) ListProjects() []map[string]any {
	return []map[string]any{{"id": "p1", "name": "api", "path": "/srv/api"}}
}
func (b *box) SessionActivity() []map[string]any {
	return []map[string]any{{"sessionId": "s1", "status": "working"}}
}
func (b *box) WorktreeReview() []map[string]any {
	return []map[string]any{{"projectId": "p1", "root": "/srv/api", "path": "/srv/api/.worktree/x", "branch": "x"}}
}
func (b *box) Do(id, path string) string          { return id + " " + path }
func (b *box) ReorderProjects(ids []string) error { b.got <- sprint(ids); return nil }
func (b *box) SaveLayout(string, string) error    { b.got <- "SaveLayout"; return nil }

// withBox is a manager connected to a box, without the ssh between.
func withBox(t *testing.T) (*Manager, *box, func() []string, *hostlink.Host) {
	t.Helper()
	var mu sync.Mutex
	var events []string
	m := New(Options{
		DataDir: t.TempDir(), Changed: func() {},
		Event: func(name string, data json.RawMessage) {
			mu.Lock()
			defer mu.Unlock()
			events = append(events, name+" "+string(data))
		},
	})
	mc := m.hold(config.MachineMeta{ID: "devbox", Name: "Dev box"})
	b := &box{got: make(chan string, 4)}
	host := hostlink.NewHost(hostlink.Hello{Home: "/home/me"}, hostlink.MethodsOf(b).Call)
	near, far := net.Pipe()
	go host.Serve(far)
	client, err := hostlink.Dial(t.Context(), near, mc.onEvent)
	if err != nil {
		t.Fatal(err)
	}
	mc.hold(client)
	t.Cleanup(func() { mc.letGo(); host.Close() })
	return m, b, func() []string { mu.Lock(); defer mu.Unlock(); return append([]string(nil), events...) }, host
}

func TestCallsGoWhereTheyBelong(t *testing.T) {
	m, _, _, _ := withBox(t)
	for _, tc := range []struct {
		method  string
		args    []json.RawMessage
		handled bool
		want    string
	}{
		{"Do", []json.RawMessage{arg("s1"), arg("x")}, true, `"s1 x"`},
		{"Do", []json.RawMessage{arg("x"), arg("/@devbox/srv/api/a.go")}, true, `"x /srv/api/a.go"`},
		{"Do", []json.RawMessage{arg("home@devbox"), arg("")}, true, `"home "`},
		{"Do", []json.RawMessage{arg("p1:/@devbox/srv/api/w"), arg("")}, true, `"p1:/srv/api/w "`},
		{"Do", []json.RawMessage{arg("s9"), arg("/srv/api")}, false, ""},
		{"Do", []json.RawMessage{arg("home"), arg("")}, false, ""},
		// The app's own windows are never a machine's to arrange.
		{"SaveLayout", []json.RawMessage{arg("p1"), arg("s1")}, false, ""},
		{"BrowserOpenTab", []json.RawMessage{arg("p1")}, false, ""},
	} {
		got, handled, err := m.Route(t.Context(), tc.method, tc.args)
		if handled != tc.handled || err != nil || string(got) != tc.want {
			t.Errorf("%s%s = %s, %v, %v; want %s, %v", tc.method, tc.args, got, handled, err, tc.want, tc.handled)
		}
	}
}

func TestListsTogether(t *testing.T) {
	m, _, _, _ := withBox(t)
	projects, ok := m.Together(t.Context(), "ListProjects", json.RawMessage(`[{"id":"mine","path":"/Users/me/x"}]`))
	if !ok {
		t.Fatal("not joined")
	}
	var list []struct{ ID, Path, GroupID, Machine string }
	if err := json.Unmarshal(projects, &list); err != nil {
		t.Fatal(err)
	}
	want := `[{mine /Users/me/x  } {p1 /@devbox/srv/api machine:devbox devbox} {home@devbox /@devbox/home/me machine:devbox devbox}]`
	if got := sprint(list); got != want {
		t.Errorf("projects = %s\nwant %s", got, want)
	}
	sessions, _ := m.Together(t.Context(), "ListSessions", json.RawMessage(`[]`))
	if s := string(sessions); !strings.Contains(s, `"projectId":"home@devbox"`) || !strings.Contains(s, `"cwd":"/@devbox/srv/api"`) {
		t.Errorf("sessions = %s", s)
	}
	review, _ := m.Together(t.Context(), "WorktreeReview", json.RawMessage(`[{"path":"/Users/me/x/.worktree/y"}]`))
	if s := string(review); !strings.Contains(s, `"/Users/me/x/.worktree/y"`) || !strings.Contains(s, `"path":"/@devbox/srv/api/.worktree/x"`) || !strings.Contains(s, `"root":"/@devbox/srv/api"`) {
		t.Errorf("worktrees = %s", s)
	}
	if _, ok := m.Together(t.Context(), "GetConfig", nil); ok {
		t.Error("took a call that lists nothing")
	}
}

func TestListsSplit(t *testing.T) {
	m, b, _, _ := withBox(t)
	_, rest, ok, err := m.Split(t.Context(), "ReorderProjects", []json.RawMessage{arg([]string{"mine", "p1", "other"})})
	if err != nil || !ok || rest.Skip || string(rest.Args[0]) != `["mine","other"]` {
		t.Errorf("left for here: %s, %v, %v", rest.Args, rest.Skip, err)
	}
	if got := <-b.got; got != "[p1]" {
		t.Errorf("the machine was asked about %s", got)
	}
	if _, rest, _, err := m.Split(t.Context(), "ReorderProjects", []json.RawMessage{arg([]string{"p1"})}); err != nil || !rest.Skip {
		t.Errorf("nothing was left for here, but it was asked: skip=%v err=%v", rest.Skip, err)
	}
	// Away: a mutating call for only that machine reports why it couldn't run; search still returns empty.
	m.find("devbox").letGo()
	if _, _, ok, err := m.Split(t.Context(), "DeleteSessionsWithHistory", []json.RawMessage{arg([]string{"s1"})}); !ok || err == nil {
		t.Errorf("away delete: ok=%v err=%v", ok, err)
	}
	if _, rest, ok, err := m.Split(t.Context(), "SearchScrollback", []json.RawMessage{arg("hi"), arg([]string{"s1"})}); !ok || err != nil || !rest.Skip {
		t.Errorf("away search: ok=%v skip=%v err=%v", ok, rest.Skip, err)
	}
}

func TestAMachineCantDriveTheApp(t *testing.T) {
	_, _, events, host := withBox(t)
	before := len(events())
	host.Publish("app:open-settings", "x")
	host.Publish("app:question", map[string]any{"id": "1"})
	host.Publish("settings:changed", nil)
	host.Publish("fs:changed", map[string]any{"path": "/srv/api"})
	deadline := time.Now().Add(3 * time.Second)
	for len(events()) < before+2 && time.Now().Before(deadline) {
		time.Sleep(5 * time.Millisecond)
	}
	// All that comes of its settings changing is that its agents are read again.
	got := slices.DeleteFunc(events()[before:], func(e string) bool { return e == `machine:agents "devbox"` })
	if len(got) != 1 || got[0] != `fs:changed {"path":"/@devbox/srv/api"}` {
		t.Errorf("passed on %v", got)
	}
}

func TestAwayItIsListedButCantBeAsked(t *testing.T) {
	m, _, _, _ := withBox(t)
	mc := m.find("devbox")
	mc.letGo()
	sessions, _ := m.Together(context.Background(), "ListSessions", nil)
	if !strings.Contains(string(sessions), `"s1"`) {
		t.Error("its sessions are gone from the list")
	}
	// Not known, so not said: it may be working still.
	if got, _ := m.Together(context.Background(), "SessionActivity", nil); string(got) != "[]" {
		t.Errorf("activity = %s", got)
	}
	_, handled, err := m.Route(t.Context(), "Do", []json.RawMessage{arg("s1"), arg("")})
	if !handled || err == nil || !strings.Contains(err.Error(), "Dev box isn't connected") {
		t.Errorf("handled = %v, err = %v", handled, err)
	}
	again := New(m.opts)
	again.Start([]config.MachineMeta{{ID: "devbox", Name: "Dev box", Off: true}})
	if again.Owner("s1") != "devbox" {
		t.Error("what it listed wasn't kept for the next launch")
	}
}

func TestTheSameComputerIsntListedTwice(t *testing.T) {
	m, _, _, host := withBox(t)
	other := m.hold(config.MachineMeta{ID: "again", Name: "Again"})
	if got := m.already(other, host.Run()); got != "That is the same computer as Dev box." {
		t.Errorf("same one: %q", got)
	}
	if got := m.already(m.find("devbox"), host.Run()); got != "" {
		t.Errorf("itself, connecting again: %q", got)
	}
	m.opts.Self = "me"
	if got := m.already(other, "me"); got != "That is this computer." {
		t.Errorf("this one: %q", got)
	}
}

func TestAMachineMovesWithoutBecomingAnother(t *testing.T) {
	m := New(Options{SSH: "/usr/bin/false", DataDir: t.TempDir(), Changed: func() {}, Event: func(string, json.RawMessage) {}})
	m.Start([]config.MachineMeta{{ID: "a", Name: "A", Address: "a.local", Off: true}, {ID: "b", Name: "B", Address: "b.local", Manual: true}})
	t.Cleanup(m.Stop)
	if got := m.States(); got[1].Status != Off || !got[1].Manual {
		t.Errorf("connected to by itself: %+v", got[1])
	}
	for address, want := range map[string]string{"-oProxyCommand=x": "Enter a host", "b.local": "here already, as B"} {
		if err := m.SetAddress("a", address); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("SetAddress(%q) = %v", address, err)
		}
	}
	if err := m.SetAddress("a", "me@new.local"); err != nil {
		t.Fatal(err)
	}
	if got := m.States()[0]; got.ID != "a" || got.Address != "me@new.local" || got.Status == Off {
		t.Errorf("after moving: %+v", got)
	}
}

// It took the call and says nothing: that isn't being back.
func TestOneThatNeverAnswersIsntShownAsConnected(t *testing.T) {
	m := New(Options{DataDir: t.TempDir(), Changed: func() {}, Event: func(string, json.RawMessage) {}})
	mc := m.hold(config.MachineMeta{ID: "devbox", Name: "Dev box"})
	stuck := make(chan struct{})
	host := hostlink.NewHost(hostlink.Hello{Home: "/home/me"}, func(string, []json.RawMessage) (any, error) {
		<-stuck
		return nil, nil
	})
	near, far := net.Pipe()
	go host.Serve(far)
	client, err := hostlink.Dial(t.Context(), near, mc.onEvent)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { close(stuck); mc.letGo(); host.Close() })
	done := make(chan bool)
	go func() { done <- mc.hold(client) }()
	select {
	case <-done:
		t.Fatal("didn't wait for its answer")
	case <-time.After(100 * time.Millisecond):
	}
	if s := m.States()[0].Status; s == Connected {
		t.Error("shown as connected before it answered")
	}
	client.Close()
	if <-done || m.States()[0].Status == Connected {
		t.Error("lost before it answered, and shown as connected")
	}
}

func TestAFailedListDoesntMarkTheMachineConnected(t *testing.T) {
	m := New(Options{DataDir: t.TempDir(), Changed: func() {}, Event: func(string, json.RawMessage) {}})
	mc := m.hold(config.MachineMeta{ID: "devbox", Name: "Dev box"})
	host := hostlink.NewHost(hostlink.Hello{Home: "/home/me"}, func(method string, _ []json.RawMessage) (any, error) {
		if method == "ListProjects" {
			return nil, fmt.Errorf("projects unavailable")
		}
		return []any{}, nil
	})
	near, far := net.Pipe()
	go host.Serve(far)
	client, err := hostlink.Dial(t.Context(), near, mc.onEvent)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { mc.letGo(); host.Close() })
	if mc.hold(client) || m.States()[0].Status == Connected {
		t.Error("marked connected even though ListProjects failed")
	}
}
