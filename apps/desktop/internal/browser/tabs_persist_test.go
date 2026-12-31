package browser

import (
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type countingSurface struct {
	stubSurface
	ensureCalls atomic.Int32
	closeCalls  atomic.Int32
	ensureUA    map[string]string
	ensureBlock chan struct{}
}

func (s *countingSurface) EnsurePage(tabID, url, ua string) error {
	s.ensureCalls.Add(1)
	if s.ensureBlock != nil {
		<-s.ensureBlock
	}
	s.mu.Lock()
	if s.ensureUA == nil {
		s.ensureUA = map[string]string{}
	}
	s.ensureUA[tabID] = ua
	s.mu.Unlock()
	return s.stubSurface.EnsurePage(tabID, url, ua)
}

func (s *countingSurface) ClosePage(tabID string) error {
	s.closeCalls.Add(1)
	return s.stubSurface.ClosePage(tabID)
}

func TestTabsPersistAndRestoreLazyEnsurePage(t *testing.T) {
	dir := t.TempDir()
	m := NewManager(nil, nil)
	m.EnablePersistence(dir)

	t1, err := m.Open("p1", "https://example.com/docs", true)
	if err != nil {
		t.Fatalf("open t1: %v", err)
	}
	t2, err := m.Open("p1", "about:blank", false)
	if err != nil {
		t.Fatalf("open t2: %v", err)
	}
	if _, err := m.SetZoom(t1.ID, 1.25); err != nil {
		t.Fatalf("set zoom: %v", err)
	}
	if _, err := m.SetDevice(t1.ID, "iphone"); err != nil {
		t.Fatalf("set device: %v", err)
	}
	m.ApplyState(t1.ID, PageState{URL: "https://example.com/docs", Title: "Docs", Finished: true})
	m.FlushTabs()

	// File must be 0o600 because URLs can contain tokens or secrets.
	info, err := os.Stat(filepath.Join(dir, "browser-tabs.json"))
	if err != nil {
		t.Fatalf("stat browser-tabs.json: %v", err)
	}
	if got := info.Mode().Perm(); got != 0o600 {
		t.Fatalf("expected 0600 permissions, got %#o", got)
	}

	// Restore into a fresh Manager with a fake surface: nothing created on Restore.
	surf := &countingSurface{ensureBlock: make(chan struct{})}
	m2 := NewManager(nil, nil)
	m2.SetSurface(surf)
	m2.EnablePersistence(dir)
	if err := m2.Restore(); err != nil {
		t.Fatalf("restore: %v", err)
	}
	if n := surf.ensureCalls.Load(); n != 0 {
		t.Fatalf("expected 0 EnsurePage calls on Restore, got %d", n)
	}

	got := m2.List([]string{"p1"})
	if len(got) != 2 {
		t.Fatalf("expected 2 restored tabs, got %d", len(got))
	}
	if got[0].ID != t1.ID || got[0].URL != "https://example.com/docs" || got[0].Title != "Docs" {
		t.Fatalf("unexpected first restored tab: %+v", got[0])
	}
	if got[0].Loading || !got[0].InApp {
		t.Fatalf("restored tab should be idle and inApp before first show: %+v", got[0])
	}
	if got[0].Zoom != 1.25 {
		t.Fatalf("expected zoom 1.25, got %v", got[0].Zoom)
	}
	if got[0].Device == nil || got[0].Device.ID != "iphone" {
		t.Fatalf("expected device iphone, got %+v", got[0].Device)
	}
	if !got[0].Focused {
		t.Fatalf("expected first tab focused")
	}
	if got[1].ID != t2.ID || got[1].URL != BlankURL {
		t.Fatalf("unexpected second restored tab: %+v", got[1])
	}

	// VisibleTabs must not wake uncreated restored tabs.
	if v := m2.VisibleTabs(got); len(v) != 0 {
		t.Fatalf("expected no visible tabs before creation, got %v", v)
	}
	if n := surf.ensureCalls.Load(); n != 0 {
		t.Fatalf("VisibleTabs must not create pages, got %d calls", n)
	}

	// Concurrent first show + tool use must call EnsurePage once and apply zoom and device.
	var wg sync.WaitGroup
	errs := make(chan error, 8)
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			errs <- m2.EnsurePage(t1.ID)
		}()
	}
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := m2.Find(t1.ID, "docs", false)
			errs <- err
		}()
	}
	time.Sleep(15 * time.Millisecond)
	close(surf.ensureBlock)
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatalf("concurrent EnsurePage/Find error: %v", err)
		}
	}
	if n := surf.ensureCalls.Load(); n != 1 {
		t.Fatalf("expected exactly 1 EnsurePage call on first show, got %d", n)
	}
	surf.mu.Lock()
	zoom := surf.zoom[t1.ID]
	sizes := append([][2]int(nil), surf.sizes...)
	ua := surf.ensureUA[t1.ID]
	surf.mu.Unlock()
	if zoom != 1.25 {
		t.Fatalf("expected saved zoom 1.25 applied on first show, got %v", zoom)
	}
	if len(sizes) != 1 || sizes[0][0] != got[0].Device.Width || sizes[0][1] != got[0].Device.Height {
		t.Fatalf("expected saved device size applied on first show, got %v", sizes)
	}
	if ua != got[0].Device.UserAgent {
		t.Fatalf("expected saved device user agent applied on first show, got %q", ua)
	}

	// Closing an uncreated restored tab must not call ClosePage on the surface.
	if err := m2.Close(t2.ID); err != nil {
		t.Fatalf("close uncreated t2: %v", err)
	}
	if n := surf.closeCalls.Load(); n != 0 {
		t.Fatalf("expected 0 ClosePage calls for uncreated tab, got %d", n)
	}

	// Closing a created tab calls ClosePage once and updates persistence.
	if err := m2.Close(t1.ID); err != nil {
		t.Fatalf("close created t1: %v", err)
	}
	if n := surf.closeCalls.Load(); n != 1 {
		t.Fatalf("expected 1 ClosePage call for created tab, got %d", n)
	}
	m2.FlushTabs()

	m3 := NewManager(nil, nil)
	m3.EnablePersistence(dir)
	if err := m3.Restore(); err != nil {
		t.Fatalf("restore after close: %v", err)
	}
	if got := m3.List(nil); len(got) != 0 {
		t.Fatalf("expected 0 tabs after closing all, got %+v", got)
	}
}

func TestTabsPruneDropsOrphans(t *testing.T) {
	dir := t.TempDir()
	surf := &countingSurface{}
	m := NewManager(nil, nil)
	m.SetSurface(surf)
	m.EnablePersistence(dir)

	keepTab, _ := m.Open("p1", "https://example.com/keep", true)
	orphanTab, _ := m.Open("p-gone", "https://example.com/gone", false)
	unshownTab, _ := m.Open("p1", "https://example.com/unshown", false)
	m.FlushTabs()

	surf2 := &countingSurface{}
	m2 := NewManager(nil, nil)
	m2.SetSurface(surf2)
	m2.EnablePersistence(dir)
	if err := m2.Restore(); err != nil {
		t.Fatalf("restore: %v", err)
	}
	removed := m2.Prune(func(tab Tab) bool {
		return tab.ProjectID == "p1" && tab.ID == keepTab.ID
	})
	if removed != 2 {
		t.Fatalf("expected 2 pruned tabs (%s, %s), got %d", orphanTab.ID, unshownTab.ID, removed)
	}
	if n := surf2.ensureCalls.Load(); n != 0 {
		t.Fatalf("prune must not create pages, got %d", n)
	}
	if n := surf2.closeCalls.Load(); n != 0 {
		t.Fatalf("prune must not ClosePage on uncreated tabs, got %d", n)
	}

	m3 := NewManager(nil, nil)
	m3.EnablePersistence(dir)
	if err := m3.Restore(); err != nil {
		t.Fatalf("restore after prune: %v", err)
	}
	remaining := m3.List(nil)
	if len(remaining) != 1 || remaining[0].ID != keepTab.ID {
		t.Fatalf("expected only %s persisted after prune, got %+v", keepTab.ID, remaining)
	}
}
