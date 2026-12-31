package browser

import (
	"encoding/json"
	"sync"
	"time"
)

// Whether pages have been visible, for an agent that can't see it. Using a tab
// wakes its page, so by the time anyone looks it is visible again: the page's
// own record is what still says that it wasn't.

// VisibilityScript keeps that record. It runs as a page begins, in the world
// the agent tooling runs in, so the page neither sees it nor can change it.
const VisibilityScript = `(() => {
  let page = Math.random().toString(36).slice(2), total = 0, since = null;
  const note = () => {
    const hidden = document.visibilityState !== 'visible', now = performance.now();
    if (since !== null) total += now - since;
    since = hidden ? now : null;
    return { page, hidden, hiddenMs: Math.round(total) };
  };
  note();
  document.addEventListener('visibilitychange', note);
  // Come back to from another page: the time away was not spent in the background.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) { page += '+'; total = 0; since = null; note(); }
  });
  window.__qtermVisibility = note;
})();`

const (
	visibilityJS  = "return window.__qtermVisibility ? window.__qtermVisibility() : null;"
	visibilityAsk = 500 * time.Millisecond
	// Every wake and sleep of a page takes it a moment to notice.
	hiddenNotice = 50 * time.Millisecond
)

// pageVisibility is a page's record: whether it is hidden now, and for how
// long it has been since it began.
type pageVisibility struct {
	Page     string `json:"page"`
	Hidden   bool   `json:"hidden"`
	HiddenMs int64  `json:"hiddenMs"`
}

// askVisibility asks the page. ok is false when it can't answer: it has not
// been created yet, is still loading, or is stopped on a dialog.
func (m *Manager) askVisibility(tabID string) (v pageVisibility, ok bool) {
	if t, open := m.Get(tabID); !open || t.Loading || !t.InApp || !m.IsPageCreated(tabID) {
		return v, false
	}
	raw, err := m.eval(tabID, visibilityJS, visibilityAsk)
	return v, err == nil && json.Unmarshal(raw, &v) == nil && v.Page != ""
}

// Visible reports whether a tab's page takes itself to be visible.
func (m *Manager) Visible(tabID string) (visible, ok bool) {
	v, ok := m.askVisibility(tabID)
	return !v.Hidden, ok
}

// VisibleTabs is Visible for many tabs at once; one that can't say is left out.
func (m *Manager) VisibleTabs(tabs []Tab) map[string]bool {
	out := make(map[string]bool, len(tabs))
	var mu sync.Mutex
	var wg sync.WaitGroup
	for _, t := range tabs {
		wg.Go(func() {
			if visible, ok := m.Visible(t.ID); ok {
				mu.Lock()
				out[t.ID] = visible
				mu.Unlock()
			}
		})
	}
	wg.Wait()
	return out
}

// HiddenSince is how visible a page has been since agent was last told:
// whether it is hidden now, and for how long it was, when that was long enough
// to matter.
func (m *Manager) HiddenSince(tabID, agent string) (now bool, was time.Duration) {
	v, ok := m.askVisibility(tabID)
	if !ok {
		return false, 0
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.tabs[tabID] == nil {
		return false, 0
	}
	told := m.told[tabID]
	if told == nil {
		told = map[string]pageVisibility{}
		m.told[tabID] = told
	}
	last, seen := told[agent]
	told[agent] = v
	// What happened before the agent first came is not its concern. A page
	// opened since then is, from its start.
	if !seen {
		return v.Hidden, 0
	}
	if last.Page == v.Page {
		v.HiddenMs -= last.HiddenMs
	}
	if was = time.Duration(v.HiddenMs) * time.Millisecond; was < hiddenNotice {
		was = 0
	}
	return v.Hidden, was
}

// BringForward selects a tab in its project's panel. One in a window of its own
// has that window raised.
func (m *Manager) BringForward(tabID string) error {
	if err := m.Focus(tabID); err != nil {
		return err
	}
	if t, _ := m.Get(tabID); t.PoppedOut {
		return m.PopOut(tabID)
	}
	return nil
}
