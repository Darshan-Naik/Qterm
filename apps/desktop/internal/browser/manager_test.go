package browser

import (
	"encoding/json"
	"strings"
	"sync"
	"testing"
	"time"
)

type stubSurface struct {
	mu    sync.Mutex
	pages map[string]string
	cmds  []NavCommand
	ua    map[string]string
	zoom  map[string]float64
	evals []string
	views []*AgentView
	sizes [][2]int
	whole int
	clip  *Rect
	held  map[string]bool
	// answer stands in for the page.
	answer func(body string) json.RawMessage
}

func (s *stubSurface) ScreenshotAll(string, string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.whole++
	return nil
}
func (s *stubSurface) ShowAgent(_ string, v *AgentView) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.views = append(s.views, v)
}
func (s *stubSurface) HoldPage(tabID string, held bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.held == nil {
		s.held = map[string]bool{}
	}
	s.held[tabID] = held
}
func (s *stubSurface) SizePage(_ string, w, h int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sizes = append(s.sizes, [2]int{w, h})
}

func (s *stubSurface) EnsurePage(tabID, url, ua string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.pages == nil {
		s.pages = map[string]string{}
	}
	s.pages[tabID] = url
	return nil
}
func (s *stubSurface) NavigatePage(tabID, url string) error { return s.EnsurePage(tabID, url, "") }
func (s *stubSurface) Command(_ string, cmd NavCommand) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cmds = append(s.cmds, cmd)
	return nil
}
func (s *stubSurface) ClosePage(tabID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.pages, tabID)
	return nil
}
func (s *stubSurface) Eval(_ string, body string, pageWorld bool, _ time.Duration) (json.RawMessage, error) {
	s.mu.Lock()
	s.evals = append(s.evals, body)
	answer := s.answer
	s.mu.Unlock()
	if answer != nil {
		return answer(body), nil
	}
	switch {
	case strings.Contains(body, "interactiveOnly"):
		return json.RawMessage(`{"url":"https://example.com","title":"Example","text":"Hello","nodes":[{"ref":"e1","role":"link","name":"Home","tag":"a","visible":true}]}`), nil
	case strings.Contains(body, "matched"):
		return json.RawMessage(`{"matched":true}`), nil
	case pageWorld:
		return json.RawMessage(`42`), nil
	}
	return json.RawMessage(`{"ok":true}`), nil
}
func (s *stubSurface) Screenshot(_, _ string, clip *Rect) error {
	s.clip = clip
	return nil
}
func (s *stubSurface) Find(string, string, bool) (bool, error) { return true, nil }
func (s *stubSurface) SetZoom(tabID string, z float64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.zoom == nil {
		s.zoom = map[string]float64{}
	}
	s.zoom[tabID] = z
	return nil
}
func (s *stubSurface) SetUserAgent(tabID, ua string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.ua == nil {
		s.ua = map[string]string{}
	}
	s.ua[tabID] = ua
	return nil
}
func (s *stubSurface) PopOut(string, string) error { return nil }
func (s *stubSurface) Dock(string) error           { return nil }

func newTestManager(t *testing.T) (*Manager, *stubSurface) {
	surf := &stubSurface{}
	m := NewManager(nil, nil)
	m.SetSurface(surf)
	SetFileRoots(func() []string { return []string{"/proj"} })
	t.Cleanup(func() { SetFileRoots(nil) })
	return m, surf
}

func TestManagerOpenNavigateClose(t *testing.T) {
	m, surf := newTestManager(t)
	tab, err := m.Open("proj", "example.com", true)
	if err != nil {
		t.Fatal(err)
	}
	if !tab.InApp || !tab.Focused || !tab.Loading || surf.pages[tab.ID] != "https://example.com" {
		t.Fatalf("tab %#v pages %#v", tab, surf.pages)
	}
	tab, err = m.Navigate(tab.ID, "localhost:5173")
	if err != nil || tab.URL != "http://localhost:5173" {
		t.Fatalf("navigate %#v %v", tab, err)
	}
	if _, err := m.Navigate(tab.ID, "file:///etc/passwd"); err == nil {
		t.Fatal("files outside projects must be refused")
	}
	if _, err := m.Navigate(tab.ID, "file:///proj/index.html"); err != nil {
		t.Fatal(err)
	}
	snap, err := m.Snapshot(tab.ID, SnapshotOptions{InteractiveOnly: true})
	if err != nil || snap.Title != "Example" || len(snap.Nodes) != 1 {
		t.Fatalf("snapshot %#v %v", snap, err)
	}
	if err := m.Close(tab.ID); err != nil {
		t.Fatal(err)
	}
	if len(m.List(nil)) != 0 || len(surf.pages) != 0 {
		t.Fatal("expected empty after close")
	}
	if err := m.Close(tab.ID); err == nil {
		t.Fatal("closing twice should fail")
	}
}

func TestFocusIsPerProject(t *testing.T) {
	m, _ := newTestManager(t)
	a, _ := m.Open("p1", "a.com", false)
	b, _ := m.Open("p1", "b.com", false)
	c, _ := m.Open("p2", "c.com", false)
	if !a.Focused || b.Focused || !c.Focused {
		t.Fatalf("first tab of a project is selected: %v %v %v", a.Focused, b.Focused, c.Focused)
	}
	if err := m.Focus(b.ID); err != nil {
		t.Fatal(err)
	}
	got, _ := m.Get(c.ID)
	if !got.Focused {
		t.Fatal("focusing in p1 must not unselect p2's tab")
	}
	// Closing the selected tab selects its neighbour in the same project.
	_ = m.Close(b.ID)
	got, _ = m.Get(a.ID)
	if !got.Focused {
		t.Fatal("neighbour should be selected")
	}
}

func TestApplyStateAndWaitLoad(t *testing.T) {
	m, _ := newTestManager(t)
	tab, _ := m.Open("p", "example.com", true)
	done := make(chan bool, 1)
	go func() {
		_, ok := m.WaitLoad(tab.ID, 2*time.Second)
		done <- ok
	}()
	if _, changed := m.ApplyState(tab.ID, PageState{URL: "https://example.com/", Title: "Ex", Loading: true, Progress: 0.5}); !changed {
		t.Fatal("state change expected")
	}
	if _, changed := m.ApplyState(tab.ID, PageState{URL: "https://example.com/", Title: "Ex", Loading: true, Progress: 0.52}); changed {
		t.Fatal("tiny progress ticks are not worth an update")
	}
	select {
	case <-done:
		t.Fatal("must wait for the finish event")
	case <-time.After(30 * time.Millisecond):
	}
	got, _ := m.ApplyState(tab.ID, PageState{URL: "https://example.com/", Title: "Ex", Finished: true, CanGoBack: true})
	if got.Loading || !got.CanGoBack || got.Title != "Ex" {
		t.Fatalf("got %#v", got)
	}
	if ok := <-done; !ok {
		t.Fatal("wait should report a finished load")
	}
	// Nothing pending: returns at once.
	if _, ok := m.WaitLoad(tab.ID, time.Millisecond); !ok {
		t.Fatal("no load in flight")
	}
}

func TestCommandGuardsHistory(t *testing.T) {
	m, surf := newTestManager(t)
	tab, _ := m.Open("p", "example.com", true)
	if _, err := m.Command(tab.ID, NavBack); err == nil {
		t.Fatal("no history yet")
	}
	m.ApplyState(tab.ID, PageState{URL: "https://example.com/2", CanGoBack: true, Finished: true})
	if _, err := m.Command(tab.ID, NavBack); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Command(tab.ID, NavReload); err != nil {
		t.Fatal(err)
	}
	if len(surf.cmds) != 2 || surf.cmds[0] != NavBack {
		t.Fatalf("cmds %v", surf.cmds)
	}
	if _, ok := ParseNavCommand("sideways"); ok {
		t.Fatal("unknown command")
	}
}

func TestDeviceAndZoom(t *testing.T) {
	m, surf := newTestManager(t)
	tab, _ := m.Open("p", "example.com", true)
	d, err := m.SetDevice(tab.ID, "iphone")
	if err != nil || d == nil || d.Width != 393 || surf.ua[tab.ID] == "" {
		t.Fatalf("device %#v %v ua %q", d, err, surf.ua[tab.ID])
	}
	d, err = m.SetDevice(tab.ID, "390x844")
	if err != nil || d.Width != 390 || d.Height != 844 || surf.ua[tab.ID] != "" {
		t.Fatalf("custom %#v %v", d, err)
	}
	if _, err := m.SetDevice(tab.ID, "toaster"); err == nil {
		t.Fatal("unknown device")
	}
	if _, err := m.SetDevice(tab.ID, "10x10"); err == nil {
		t.Fatal("too small")
	}
	if d, err := m.SetDevice(tab.ID, "desktop"); err != nil || d != nil {
		t.Fatal("desktop clears the device")
	}
	if z, _ := m.SetZoom(tab.ID, 9); z != maxZoom {
		t.Fatalf("zoom clamp %v", z)
	}
	if z, _ := m.SetZoom(tab.ID, 0); z != 1 {
		t.Fatalf("zoom reset %v", z)
	}
}

func TestPageMessagesFillRingBuffers(t *testing.T) {
	m, _ := newTestManager(t)
	tab, _ := m.Open("p", "example.com", true)
	m.HandlePageMessage(tab.ID, false, `{"k":"console","level":"error","text":"early"}`)
	for i := 0; i < maxConsoleEntries+50; i++ {
		m.HandlePageMessage(tab.ID, false, `{"k":"console","level":"log","text":"x"}`)
	}
	m.HandlePageMessage(tab.ID, false, `{"k":"console","level":"error","text":"boom"}`)
	logs, _ := m.Console(tab.ID, false)
	if len(logs) > maxConsoleEntries || logs[len(logs)-1].Text != "boom" {
		t.Fatalf("console len %d last %#v", len(logs), logs[len(logs)-1])
	}
	m.HandlePageMessage(tab.ID, false, `{"k":"net","id":"r1","method":"GET","url":"https://api.x/a","status":200,"type":"fetch"}`)
	m.HandlePageMessage(tab.ID, false, `{"k":"net","id":"r2","method":"POST","url":"https://api.x/b","status":500,"type":"fetch"}`)
	failed, _ := m.Network(tab.ID, NetworkQuery{FailedOnly: true})
	if len(failed) != 1 || failed[0].ID != "r2" {
		t.Fatalf("failed %#v", failed)
	}
	byURL, _ := m.Network(tab.ID, NetworkQuery{URLContains: "X/A", Clear: true})
	if len(byURL) != 1 || byURL[0].ID != "r1" {
		t.Fatalf("by url %#v", byURL)
	}
	if rest, _ := m.Network(tab.ID, NetworkQuery{}); len(rest) != 0 {
		t.Fatal("clear empties the log")
	}
	// The page can't fake an element pick; the isolated world can.
	if _, ok := m.HandlePageMessage(tab.ID, false, `{"k":"pick","element":{"selector":"a"}}`); ok {
		t.Fatal("untrusted pick accepted")
	}
	ev, ok := m.HandlePageMessage(tab.ID, true, `{"k":"pick","element":{"selector":"a","label":"a"}}`)
	if !ok || ev.Kind != "pick" || ev.Element.Selector != "a" {
		t.Fatalf("pick %#v", ev)
	}
	if _, ok := m.HandlePageMessage(tab.ID, false, `not json`); ok {
		t.Fatal("garbage ignored")
	}
}

func TestNotesQueuePerProjectAcrossTabs(t *testing.T) {
	m, surface := newTestManager(t)
	a, _ := m.Open("p1", "a.com", true)
	a2, _ := m.Open("p1", "a.com/two", true)
	b, _ := m.Open("p2", "b.com", true)
	if _, err := m.AddNote(a.ID, "  ", NoteElement{}); err == nil {
		t.Fatal("empty comment refused")
	}
	n, err := m.AddNote(a.ID, "Make this bigger", NoteElement{Selector: "#hero"})
	if err != nil || n.ProjectID != "p1" {
		t.Fatalf("note %#v %v", n, err)
	}
	second, _ := m.AddNote(a2.ID, "Too dark", NoteElement{Selector: "footer"})
	_, _ = m.AddNote(b.ID, "Wrong colour", NoteElement{Selector: "h1"})
	if got := m.Notes("p1"); len(got) != 2 || got[0].ID != n.ID || got[1].ID != second.ID {
		t.Fatalf("p1 notes %#v", got)
	}
	if got := m.Notes(""); len(got) != 3 {
		t.Fatalf("every project's: %#v", got)
	}

	// Pins carry the queue's numbers, on the page they were left on.
	surface.evals = nil
	if err := m.SyncPins(a2.ID); err != nil || !strings.Contains(surface.evals[0], `[{"n":2,"selector":"footer"`) {
		t.Fatalf("pins %v %.200s", err, surface.evals)
	}

	_ = m.Close(a.ID)
	if got := m.Notes("p1"); len(got) != 2 {
		t.Fatalf("notes outlive their tab: %#v", got)
	}
	m.SetNoteScreenshot(n.ID, "/tmp/late.png")
	if got := m.Notes("p1")[0].ScreenshotPath; got != "/tmp/late.png" {
		t.Fatalf("a picture that came late: %q", got)
	}
	m.RemoveNotes("p1", n.ID)
	if got := m.Notes("p1"); len(got) != 1 || got[0].ID != second.ID {
		t.Fatalf("removed one: %#v", got)
	}
	m.RemoveNotes("p1")
	if len(m.Notes("p1")) != 0 || len(m.Notes("p2")) != 1 {
		t.Fatal("cleared one project's")
	}
}

func TestReadComponent(t *testing.T) {
	m, surface := newTestManager(t)
	tab, _ := m.Open("p1", "a.com", true)
	surface.answer = func(string) json.RawMessage {
		return json.RawMessage(`{"component":"Button < Toolbar < App","source":"/src/Button.tsx:12"}`)
	}
	el := NoteElement{Selector: "button"}
	m.ReadComponent(tab.ID, &el)
	if el.Component != "Button < Toolbar < App" || el.Source != "/src/Button.tsx:12" {
		t.Fatalf("got %+v", el)
	}
	surface.answer = func(string) json.RawMessage { return json.RawMessage(`null`) }
	el = NoteElement{Selector: "button"}
	m.ReadComponent(tab.ID, &el)
	if el.Component != "" || el.Source != "" {
		t.Fatalf("a page that doesn't say: %+v", el)
	}
}

func TestAddSketchNoteAllowsEmptyComment(t *testing.T) {
	m, _ := newTestManager(t)
	tab, _ := m.Open("p1", "a.com", true)
	if _, err := m.AddSketchNote(tab.ID, "", ""); err == nil {
		t.Fatal("missing screenshot path must fail")
	}
	n, err := m.AddSketchNote(tab.ID, "", "/tmp/sketch-1.png")
	if err != nil || n.ScreenshotPath != "/tmp/sketch-1.png" || n.Element.Label != "Marked screenshot" {
		t.Fatalf("sketch note %#v %v", n, err)
	}
	if got := m.TabNotes(tab.ID); len(got) != 1 || got[0].ID != n.ID {
		t.Fatalf("notes %#v", got)
	}
}

func TestWaitAndEvaluate(t *testing.T) {
	m, _ := newTestManager(t)
	tab, _ := m.Open("p", "example.com", true)
	if _, err := m.Wait(tab.ID, WaitQuery{}, time.Second); err == nil {
		t.Fatal("needs something to wait for")
	}
	res, err := m.Wait(tab.ID, WaitQuery{Text: "Hello"}, time.Second)
	if err != nil || res["matched"] != true {
		t.Fatalf("wait %#v %v", res, err)
	}
	res, _ = m.Wait(tab.ID, WaitQuery{URL: "nope"}, 300*time.Millisecond)
	if res["matched"] != false {
		t.Fatal("url never matches")
	}
	if ClampWait(0) != 10*time.Second || ClampWait(time.Hour) != maxWaitTimeout {
		t.Fatal("wait clamp")
	}
	raw, err := m.Evaluate(tab.ID, "1 + 41")
	if err != nil || string(raw) != "42" {
		t.Fatalf("eval %s %v", raw, err)
	}
}

func TestOpenWithoutSurfaceGoesExternal(t *testing.T) {
	var opened string
	m := NewManager(nil, func(u string) error { opened = u; return nil })
	tab, err := m.Open("p", "example.com", true)
	if err != nil || tab.InApp || opened != "https://example.com" {
		t.Fatalf("tab %#v opened %q err %v", tab, opened, err)
	}
}

func TestAFailedLoadIsForgottenAsTheNextBegins(t *testing.T) {
	m := NewManager(nil, nil)
	m.SetSurface(&stubSurface{})
	tab, _ := m.Open("p", "https://example.com", true)
	fail := func() {
		m.ApplyState(tab.ID, PageState{URL: "https://example.com/"})
		m.LoadFailed(tab.ID, "https://example.com/gone", "No server")
		if got, _ := m.Get(tab.ID); got.Error != "No server" || got.FailedURL != "https://example.com/gone" {
			t.Fatalf("%#v", got)
		}
	}
	forgotten := func(what string) {
		t.Helper()
		if got, _ := m.Get(tab.ID); got.Error != "" || got.FailedURL != "" {
			t.Fatalf("%s: %#v", what, got)
		}
	}
	fail()
	if _, changed := m.ApplyState(tab.ID, PageState{URL: "https://example.com/", Loading: true}); !changed {
		t.Fatal("the panel has to hear of it")
	}
	forgotten("a link that was followed")
	fail()
	_, _ = m.Navigate(tab.ID, "https://example.com/two")
	forgotten("an address that was typed")
	fail()
	_, _ = m.Command(tab.ID, NavReload)
	forgotten("a reload")
}

func TestATabSaysAnAgentIsInIt(t *testing.T) {
	m := NewManager(nil, nil)
	m.SetSurface(&stubSurface{})
	var news []bool
	m.OnAgent(func(id string) { tab, _ := m.Get(id); news = append(news, tab.Agent) })
	tab, _ := m.Open("p", "https://example.com", true)
	m.AgentUsing(tab.ID, Visitor{Agent: "a"})
	m.AgentUsing(tab.ID, Visitor{Agent: "a", Color: "#ffffff"})
	m.AgentLeft("a")
	if len(news) != 2 || !news[0] || news[1] {
		t.Fatalf("told once as it came and once as it left: %v", news)
	}
}
