package appext

import (
	"reflect"
	"strings"
	"testing"
)

type asked struct {
	action string
	params map[string]any
}

// fakeWindow answers for the main window; anything else panics on the nil
// interface, which the test would show.
type fakeWindow struct {
	HostCallbacks
	answer  any
	asks    []asked
	told    []asked
	opened  []string
	banners []Banner
	typed   []string
	focused string
	reads   []int
}

func (f *fakeWindow) UIAsk(_, action string, params map[string]any) (any, error) {
	f.asks = append(f.asks, asked{action, params})
	return f.answer, nil
}
func (f *fakeWindow) UIRequest(_, action string, params map[string]any) error {
	f.told = append(f.told, asked{action, params})
	return nil
}
func (f *fakeWindow) OpenURL(url string) error        { f.opened = append(f.opened, url); return nil }
func (f *fakeWindow) ShowNotification(b Banner) error { f.banners = append(f.banners, b); return nil }
func (f *fakeWindow) FocusedSessionID() string        { return f.focused }
func (f *fakeWindow) WriteSession(id, text string) error {
	f.typed = append(f.typed, id+":"+text)
	return nil
}
func (f *fakeWindow) ReadTerminal(id string, maxChars int) (Terminal, string, bool, error) {
	f.reads = append(f.reads, maxChars)
	return Terminal{ID: id}, "out", true, nil
}

func windowHost(t *testing.T) (*Host, *fakeWindow) {
	t.Helper()
	const caps = `"shell:open","notifications","terminals:read","terminals:control"`
	dir := writeExt(t, t.TempDir(), "asker", `{"manifestVersion":1,"id":"asker","name":"Asker","version":"1","capabilities":[`+caps+`],
		"contributes":{"dialogs":[{"id":"note","title":"Note","entry":"note.html"}]}}`)
	persist := &memPersist{records: map[string]Record{"asker": {
		ID: "asker", Enabled: true, Source: Source{Kind: "link", Location: dir},
		Granted: []string{"shell:open", "notifications", "terminals:read", "terminals:control"},
	}}}
	f := &fakeWindow{}
	m, err := NewManager(t.TempDir(), persist, f)
	if err != nil {
		t.Fatal(err)
	}
	m.loadLocked("asker")
	return m.host, f
}

func mustCall(t *testing.T, h *Host, method string, params map[string]any) any {
	t.Helper()
	out, err := h.CallHost("asker", method, params)
	if err != nil {
		t.Fatalf("%s: %v", method, err)
	}
	return out
}

func TestOpenExternalTakesOnlyWebLinks(t *testing.T) {
	h, f := windowHost(t)
	for _, bad := range []string{"file:///etc/passwd", "x-apple.systempreferences:", "javascript:alert(1)", "qterm://extension/install?url=x", "/Applications/Calculator.app", "https:"} {
		if _, err := h.CallHost("asker", "shell.openExternal", map[string]any{"url": bad}); err == nil {
			t.Fatalf("opened %q", bad)
		}
	}
	mustCall(t, h, "shell.openExternal", map[string]any{"url": "HTTPS://example.com/a?b=c"})
	if !reflect.DeepEqual(f.opened, []string{"HTTPS://example.com/a?b=c"}) {
		t.Fatalf("opened %v", f.opened)
	}
}

func TestNotificationsNameTheExtension(t *testing.T) {
	h, f := windowHost(t)
	mustCall(t, h, "notifications.show", map[string]any{"title": "Qterm", "body": "Hi"})
	mustCall(t, h, "notifications.show", map[string]any{"body": "Only a body"})
	want := []Banner{{From: "Asker", Title: "Qterm", Body: "Hi"}, {From: "Asker", Title: "Asker", Body: "Only a body"}}
	if !reflect.DeepEqual(f.banners, want) {
		t.Fatalf("banners %+v", f.banners)
	}
}

func TestConfirmReadsOldAndNewNames(t *testing.T) {
	h, f := windowHost(t)
	f.answer = true
	cases := []struct{ in, want map[string]any }{
		{map[string]any{"title": "Clear?", "description": "All of it", "confirmLabel": "Clear", "destructive": true},
			map[string]any{"title": "Clear?", "description": "All of it", "confirmLabel": "Clear", "destructive": true}},
		{map[string]any{"message": "Clear?", "ok": "Yes"},
			map[string]any{"title": "Clear?", "description": "", "confirmLabel": "Yes", "destructive": false}},
		{map[string]any{"title": "Clear", "message": "Sure?", "cancel": "No"},
			map[string]any{"title": "Clear", "description": "Sure?", "cancelLabel": "No"}},
	}
	for i, c := range cases {
		if got := mustCall(t, h, "ui.confirm", c.in); got != true {
			t.Fatalf("case %d answered %v", i, got)
		}
		got := f.asks[len(f.asks)-1].params
		for k, v := range c.want {
			if got[k] != v {
				t.Fatalf("case %d: %s = %v, want %v", i, k, got[k], v)
			}
		}
		if got["asker"] != "Asked by the “Asker” extension." {
			t.Fatalf("asker = %v", got["asker"])
		}
	}
	// A window that went away is a no.
	f.answer = nil
	if got := mustCall(t, h, "ui.confirm", map[string]any{"title": "Clear?"}); got != false {
		t.Fatalf("answered %v", got)
	}
	if _, err := h.CallHost("asker", "ui.confirm", map[string]any{}); err == nil {
		t.Fatal("asked nothing")
	}
}

func TestMenusAndDialogsResolveTheAnswer(t *testing.T) {
	h, f := windowHost(t)
	f.answer = "open"
	items := []any{map[string]any{"id": "open", "label": "Open", "icon": "play"}, map[string]any{"separator": true}}
	if got := mustCall(t, h, "ui.showMenu", map[string]any{"item": "status", "items": items}); got != "open" {
		t.Fatalf("picked %v", got)
	}
	if got := f.asks[0].params; got["item"] != "status" || got["x"] != nil {
		t.Fatalf("menu %v", got)
	}
	if _, err := h.CallHost("asker", "ui.showMenu", map[string]any{"items": []any{map[string]any{"separator": true}}}); err == nil {
		t.Fatal("drew an empty menu")
	}
	f.answer = map[string]any{"text": "hi"}
	got := mustCall(t, h, "ui.openDialog", map[string]any{"dialog": "note", "params": map[string]any{"a": 1.0}})
	if !reflect.DeepEqual(got, f.answer) {
		t.Fatalf("dialog result %v", got)
	}
	if p := f.asks[len(f.asks)-1].params["params"]; !reflect.DeepEqual(p, map[string]any{"a": 1.0}) {
		t.Fatalf("dialog params %v", p)
	}
	if _, err := h.CallHost("asker", "ui.openDialog", map[string]any{"dialog": "nope"}); err == nil {
		t.Fatal("opened a dialog it doesn't have")
	}
	if h.asking("asker") {
		t.Fatal("still asking")
	}
}

func TestSidebarAndBadgeKeepBothShapes(t *testing.T) {
	h, f := windowHost(t)
	mustCall(t, h, "ui.setSidebar", map[string]any{"view": "notes", "visible": false})
	mustCall(t, h, "ui.setSidebar", map[string]any{"side": "left"})
	mustCall(t, h, "ui.setSidebar", map[string]any{"side": "right", "open": true})
	mustCall(t, h, "ui.setBadge", map[string]any{"item": "status", "text": "3"})
	mustCall(t, h, "ui.openSettings", map[string]any{"section": "appearance"})
	want := []map[string]any{
		{"view": "notes", "visible": false},
		{"side": "left"},
		{"side": "right", "open": true},
		{"item": "status", "text": "3", "badge": nil, "count": nil},
		{"page": "appearance"},
	}
	for i, w := range want {
		if !reflect.DeepEqual(f.told[i].params, w) {
			t.Fatalf("%d: %v, want %v", i, f.told[i].params, w)
		}
	}
}

func TestTerminalWriteSubmitsInputButNotText(t *testing.T) {
	h, f := windowHost(t)
	f.focused = "front"
	mustCall(t, h, "terminals.write", map[string]any{"terminalId": "t1", "input": "ls"})
	mustCall(t, h, "terminals.write", map[string]any{"terminalId": "t1", "input": "y", "submit": false})
	mustCall(t, h, "terminals.write", map[string]any{"text": "ls\n"})
	mustCall(t, h, "terminals.write", map[string]any{"sessionId": "t2", "text": " a "})
	want := []string{"t1:ls\r", "t1:y", "front:ls\n", "t2: a "}
	if !reflect.DeepEqual(f.typed, want) {
		t.Fatalf("typed %q", f.typed)
	}
	mustCall(t, h, "terminals.read", map[string]any{"terminalId": "t1"})
	mustCall(t, h, "terminals.read", map[string]any{"sessionId": "t1"})
	mustCall(t, h, "terminals.read", map[string]any{"terminalId": "t1", "maxChars": 5.0})
	if !reflect.DeepEqual(f.reads, []int{4000, 64_000, 200}) {
		t.Fatalf("reads %v", f.reads)
	}
}

func TestCutKeepsWholeCharacters(t *testing.T) {
	if got := cut("aé"+strings.Repeat("x", 5), 2); got != "a" {
		t.Fatalf("cut %q", got)
	}
}
