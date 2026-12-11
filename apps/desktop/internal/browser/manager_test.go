package browser

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

type stubSurface struct {
	pages map[string]string
}

func (s *stubSurface) EnsurePage(tabID, title, url string) error {
	if s.pages == nil {
		s.pages = map[string]string{}
	}
	s.pages[tabID] = url
	return nil
}
func (s *stubSurface) NavigatePage(tabID, title, url string) error {
	return s.EnsurePage(tabID, title, url)
}
func (s *stubSurface) FocusPage(string) error { return nil }
func (s *stubSurface) ClosePage(tabID string) error {
	delete(s.pages, tabID)
	return nil
}
func (s *stubSurface) ReloadPage(string) error { return nil }
func (s *stubSurface) Eval(_ string, body string, _ time.Duration) (json.RawMessage, error) {
	if strings.Contains(body, "location.href") {
		return json.RawMessage(`{"url":"https://example.com","title":"Example","text":"Hello","nodes":[{"ref":"e1","role":"link","name":"Home","tag":"a","visible":true}]}`), nil
	}
	return json.RawMessage(`{"ok":true}`), nil
}

func TestManagerOpenNavigateCloseInApp(t *testing.T) {
	surf := &stubSurface{}
	m := NewManager(nil, nil)
	m.SetSurface(surf)
	tab, err := m.Open("proj", "example.com", true)
	if err != nil {
		t.Fatal(err)
	}
	if !tab.InApp || !tab.Focused || surf.pages[tab.ID] != "https://example.com" {
		t.Fatalf("tab %#v pages %#v", tab, surf.pages)
	}
	tab, err = m.Navigate(tab.ID, "https://example.com/x")
	if err != nil || tab.URL != "https://example.com/x" {
		t.Fatalf("navigate %#v %v", tab, err)
	}
	snap, err := m.Snapshot(tab.ID, 10, 100)
	if err != nil || snap.Title != "Example" || len(snap.Nodes) != 1 {
		t.Fatalf("snapshot %#v %v", snap, err)
	}
	if _, err := m.Act(tab.ID, ActRequest{Kind: "click", Ref: "e1"}); err != nil {
		t.Fatal(err)
	}
	if err := m.Close(tab.ID); err != nil {
		t.Fatal(err)
	}
	if len(m.List(nil)) != 0 || len(surf.pages) != 0 {
		t.Fatal("expected empty after close")
	}
}

func TestActJSRejectsUnknown(t *testing.T) {
	if _, err := actJS(ActRequest{Kind: "fly"}); err == nil {
		t.Fatal("expected error")
	}
}
