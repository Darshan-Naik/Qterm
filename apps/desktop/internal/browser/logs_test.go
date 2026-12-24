package browser

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestRequestsAreFollowedToTheirEnd(t *testing.T) {
	m, surf := newTestManager(t)
	tab, _ := m.Open("p", "example.com", true)
	say := func(raw string) { m.HandlePageMessage(tab.ID, false, raw) }
	say(`{"k":"net","id":"ab-1","method":"GET","url":"https://x/a","pending":true}`)
	say(`{"k":"net","id":"ab-2","method":"GET","url":"https://x/b","pending":true}`)
	say(`{"k":"net","id":"ab-1","method":"GET","url":"https://x/a","status":500,"ms":12}`)
	list, _ := m.Network(tab.ID, NetworkQuery{})
	if len(list) != 2 || list[0].Status != 500 || list[0].Pending || !list[0].Failed() || !list[1].Pending || list[1].Failed() {
		t.Fatalf("list %#v", list)
	}
	say(`{"k":"meta","favicon":"","page":"cd"}`)
	list, _ = m.Network(tab.ID, NetworkQuery{})
	if list[1].Pending || list[1].Error != cancelledRequest || list[1].Failed() {
		t.Fatalf("a page that left gave up on it: %#v", list[1])
	}

	surf.answer = func(string) json.RawMessage {
		return json.RawMessage(`{"requestHeaders":{"Authorization":"Bearer abc","accept":"*/*"},"responseHeaders":{"set-cookie":"sid=1"},"body":"{\"error\":1}","bodyNote":"","status":1}`)
	}
	d, err := m.NetworkDetail(tab.ID, "ab-1")
	if err != nil || d.Status != 500 || d.Body != `{"error":1}` || d.RequestHeaders["accept"] != "*/*" {
		t.Fatalf("detail %#v %v", d, err)
	}
	if raw, _ := json.Marshal(d); strings.Contains(string(raw), "Bearer") || strings.Contains(string(raw), "sid=1") {
		t.Fatalf("a login got out: %s", raw)
	}
	surf.answer = func(string) json.RawMessage { return json.RawMessage(`null`) }
	if d, err = m.NetworkDetail(tab.ID, "ab-1"); err != nil || d.BodyNote == "" {
		t.Fatalf("says why there is no body: %#v %v", d, err)
	}
	if _, err = m.NetworkDetail(tab.ID, "zz-9"); err == nil {
		t.Fatal("unknown request")
	}
}

func TestErrorsSinceSurvivesClearing(t *testing.T) {
	l := &tabLogs{}
	l.addConsole(ConsoleEntry{Level: "error", Text: "a"})
	seen := l.errors
	l.console = nil
	l.addConsole(ConsoleEntry{Level: "log", Text: "b"})
	l.addConsole(ConsoleEntry{Level: "error", Text: "c"})
	l.addConsole(ConsoleEntry{Level: "error", Text: "d"})
	if got := l.errorsSince(seen, 10); strings.Join(got, "") != "cd" {
		t.Fatalf("got %v", got)
	}
	if got := l.errorsSince(seen, 1); strings.Join(got, "") != "d" {
		t.Fatalf("the latest win: %v", got)
	}
}
