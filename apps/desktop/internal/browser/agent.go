package browser

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	maxWaitTimeout  = 30 * time.Second
	waitPollEvery   = 250 * time.Millisecond
	actSettle       = 250 * time.Millisecond
	paintSettle     = 120 * time.Millisecond
	actLoadTimeout  = 6 * time.Second
	maxEffectErrors = 10
	maxReadPageText = 40000
)

// Snapshot captures a compact DOM summary for agents.
func (m *Manager) Snapshot(tabID string, o SnapshotOptions) (SnapshotResult, error) {
	var out SnapshotResult
	if err := m.run(tabID, snapshotJS(o), &out); err != nil {
		return SnapshotResult{}, err
	}
	m.mu.Lock()
	if marks := m.marks[tabID]; len(marks) > 0 {
		out.Marks = append([]AnnotationView(nil), marks...)
	}
	m.mu.Unlock()
	return out, nil
}

// ReadText returns the visible text of the page or of one part of it.
func (m *Manager) ReadText(tabID, selector string) (string, error) {
	var out struct {
		Text string `json:"text"`
	}
	err := m.run(tabID, readTextJS(strings.TrimSpace(selector), maxReadPageText), &out)
	return out.Text, err
}

// run runs a page script (see script) and decodes what it returned. What a
// script couldn't do comes back as the error it named.
func (m *Manager) run(tabID, body string, out any) error {
	raw, err := m.eval(tabID, body, defaultEvalTimeout)
	if err != nil {
		return err
	}
	var failed struct {
		Error string `json:"error"`
	}
	if json.Unmarshal(raw, &failed) == nil && failed.Error != "" {
		return &PageError{failed.Error}
	}
	if out == nil {
		return nil
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return fmt.Errorf("The page gave no answer. It may have been loading; try again.")
	}
	return nil
}

// PageError is something a page couldn't do, in words an agent can act on.
type PageError struct{ msg string }

func (e *PageError) Error() string { return e.msg }

func (m *Manager) locate(tabID, ref, selector string) (Located, error) {
	var at Located
	err := m.run(tabID, locateJS(ref, selector), &at)
	return at, err
}

// reach finds the element and brings the agent's cursor to it. The page may
// have moved on by the time that arrives, so it is found again then.
func (m *Manager) reach(tabID string, req ActRequest) error {
	at, err := m.locate(tabID, req.Ref, req.Selector)
	if err != nil {
		return err
	}
	if wait := m.presence.pointAt(tabID, at); wait > 0 {
		time.Sleep(wait)
		_, err = m.locate(tabID, req.Ref, req.Selector)
	}
	return err
}

// Act performs a page interaction and reports what it changed: the new url
// and title if they changed, console errors it caused, and loading when the
// page was still loading afterwards.
func (m *Manager) Act(tabID string, req ActRequest) (map[string]any, error) {
	req, err := req.normalized()
	if err != nil {
		return nil, err
	}
	m.mu.Lock()
	tab, ok := m.tabs[tabID]
	if !ok {
		m.mu.Unlock()
		return nil, errNoTab(tabID)
	}
	before, seen := *tab, m.logsFor(tabID).errors
	m.mu.Unlock()
	if req.hasTarget() {
		if err := m.reach(tabID, req); err != nil {
			return nil, err
		}
	}
	if action := actionKinds[req.Kind].show(req); action != nil {
		m.presence.act(tabID, *action)
	}
	out := map[string]any{}
	if err := m.run(tabID, actJS(req), &out); err != nil {
		// A click that leaves the page takes the script's answer with it.
		if _, refused := err.(*PageError); refused || !m.leaving(tabID, before) {
			return nil, err
		}
		out = map[string]any{}
	}
	out["ok"] = true
	m.addEffects(tabID, before, seen, out)
	return out, nil
}

// leaving reports whether a tab is on its way to another page.
func (m *Manager) leaving(tabID string, before Tab) bool {
	t, ok := m.Get(tabID)
	return ok && (t.Loading || t.URL != before.URL)
}

// addEffects waits for what an action set off, then adds what it changed.
func (m *Manager) addEffects(tabID string, before Tab, seenErrors int, out map[string]any) {
	// Long enough for a navigation, or a re-render, to have begun.
	time.Sleep(actSettle)
	after, settled := m.WaitLoad(tabID, actLoadTimeout)
	if after.ID == "" {
		return
	}
	if after.URL != before.URL {
		out["url"] = after.URL
	}
	if after.Title != before.Title {
		out["title"] = after.Title
	}
	if !settled {
		out["loading"] = true
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if errs := m.logsFor(tabID).errorsSince(seenErrors, maxEffectErrors); len(errs) > 0 {
		out["consoleErrors"] = errs
	}
}

// WaitQuery is what browser_wait waits for; every given part must hold.
type WaitQuery struct {
	Text     string
	Selector string
	URL      string
}

// Wait polls the page until q holds or timeout. It survives navigations
// because each check is its own short script.
func (m *Manager) Wait(tabID string, q WaitQuery, timeout time.Duration) (map[string]any, error) {
	if q.Text == "" && q.Selector == "" && q.URL == "" {
		return nil, fmt.Errorf("Give at least one of \"text\", \"selector\" or \"url\" to wait for.")
	}
	timeout = ClampWait(timeout)
	deadline := time.Now().Add(timeout)
	for {
		t, ok := m.Get(tabID)
		if !ok {
			return nil, errNoTab(tabID)
		}
		urlOK := q.URL == "" || strings.Contains(t.URL, q.URL)
		if urlOK {
			if q.Text == "" && q.Selector == "" {
				return map[string]any{"matched": true, "url": t.URL}, nil
			}
			var res struct {
				Matched bool `json:"matched"`
			}
			err := m.run(tabID, waitCheckJS(q.Text, q.Selector), &res)
			if refused, ok := err.(*PageError); ok {
				return nil, refused
			}
			if err == nil && res.Matched {
				return map[string]any{"matched": true, "url": t.URL}, nil
			}
		}
		if time.Now().After(deadline) {
			return map[string]any{"matched": false, "url": t.URL}, nil
		}
		time.Sleep(waitPollEvery)
	}
}

// ClampWait bounds a requested wait: 10s by default, at most 30s.
func ClampWait(d time.Duration) time.Duration {
	if d <= 0 {
		return 10 * time.Second
	}
	if d > maxWaitTimeout {
		return maxWaitTimeout
	}
	return d
}

// Evaluate runs a JS expression (or, failing that, a function body) in the
// page's own world and returns its JSON value.
func (m *Manager) Evaluate(tabID, expression string) (json.RawMessage, error) {
	expression = strings.TrimSpace(expression)
	if expression == "" {
		return nil, fmt.Errorf("Need an expression.")
	}
	surface, err := m.surfaceFor(tabID)
	if err != nil {
		return nil, err
	}
	raw, err := surface.Eval(tabID, "return ("+expression+"\n);", true, defaultEvalTimeout)
	if err != nil && strings.Contains(err.Error(), "SyntaxError") {
		raw, err = surface.Eval(tabID, expression, true, defaultEvalTimeout)
	}
	return raw, err
}

// ScreenshotOptions picks what browser_screenshot captures.
type ScreenshotOptions struct {
	Ref      string
	Selector string
	// FullPage is the whole page, not just what is on screen.
	FullPage bool
}

// Screenshot saves a PNG of the visible page, of one element, or of the whole
// page, and returns its path.
func (m *Manager) Screenshot(tabID string, o ScreenshotOptions) (string, error) {
	surface, err := m.surfaceFor(tabID)
	if err != nil {
		return "", err
	}
	var clip *Rect
	if ref, sel := strings.TrimSpace(o.Ref), strings.TrimSpace(o.Selector); ref != "" || sel != "" {
		at, err := m.locate(tabID, ref, sel)
		if err != nil {
			return "", err
		}
		t, _ := m.Get(tabID)
		if clip = at.clip(t.Zoom); clip == nil {
			return "", fmt.Errorf("That element has no size on screen.")
		}
		// The page was just scrolled to it; let that paint.
		time.Sleep(paintSettle)
	}
	dir := ScreenshotDir()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	path := filepath.Join(dir, fmt.Sprintf("%s-%d.png", shortID(tabID), time.Now().UnixMilli()))
	if o.FullPage && clip == nil {
		err = surface.ScreenshotAll(tabID, path)
	} else {
		err = surface.Screenshot(tabID, path, clip)
	}
	if err != nil {
		return "", err
	}
	return path, nil
}

// StartPick lets the user pick an element on the page to comment on.
func (m *Manager) StartPick(tabID string) error {
	_, err := m.eval(tabID, pickJS, defaultEvalTimeout)
	return err
}

// StopPick ends pick mode and clears its highlight.
func (m *Manager) StopPick(tabID string) error {
	_, err := m.eval(tabID, stopPickJS, defaultEvalTimeout)
	return err
}

// SyncPins renders numbered badges for the element notes left on the page a tab
// is showing, numbered as in the project's queue.
func (m *Manager) SyncPins(tabID string) error {
	tab, ok := m.Get(tabID)
	if !ok {
		return errNoTab(tabID)
	}
	pins := []notePin{}
	for i, n := range m.Notes(normProject(tab.ProjectID)) {
		if n.TabID != tabID || n.PageURL != tab.URL || strings.TrimSpace(n.Element.Selector) == "" {
			continue
		}
		pins = append(pins, notePin{
			Number:   i + 1,
			Selector: n.Element.Selector,
			Label:    n.Element.Label,
		})
	}
	raw, err := json.Marshal(pins)
	if err != nil {
		return err
	}
	_, err = m.eval(tabID, syncPinsJS(string(raw)), 3*time.Second)
	return err
}

// Annotate draws or clears agent marks on the page.
func (m *Manager) Annotate(tabID string, req AnnotateRequest) (AnnotationView, error) {
	if req.Clear && strings.TrimSpace(req.Label) == "" && strings.TrimSpace(req.Ref) == "" && strings.TrimSpace(req.Selector) == "" {
		if _, err := m.eval(tabID, annotateJS(req, ""), defaultEvalTimeout); err != nil {
			return AnnotationView{}, err
		}
		m.mu.Lock()
		delete(m.marks, tabID)
		m.mu.Unlock()
		return AnnotationView{}, nil
	}
	id := uuid.NewString()
	view := AnnotationView{ID: id, Ref: req.Ref, Selector: req.Selector, Label: req.Label, Color: req.Color}
	if err := m.run(tabID, annotateJS(req, id), &view); err != nil {
		return AnnotationView{}, err
	}
	m.mu.Lock()
	m.marks[tabID] = append(m.marks[tabID], view)
	m.mu.Unlock()
	return view, nil
}

// Annotations returns the agent marks drawn on a tab's current page.
func (m *Manager) Annotations(tabID string) []AnnotationView {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]AnnotationView(nil), m.marks[tabID]...)
}

func shortID(id string) string {
	if len(id) > 8 {
		return id[:8]
	}
	return id
}
