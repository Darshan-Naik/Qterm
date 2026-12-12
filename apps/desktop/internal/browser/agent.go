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
	actSettle       = 350 * time.Millisecond
	maxReadPageText = 40000
)

// Snapshot captures a compact DOM summary for agents.
func (m *Manager) Snapshot(tabID string, o SnapshotOptions) (SnapshotResult, error) {
	raw, err := m.eval(tabID, snapshotJS(o), defaultEvalTimeout)
	if err != nil {
		return SnapshotResult{}, err
	}
	out, err := DecodeSnapshot(raw)
	if err != nil {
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
	raw, err := m.eval(tabID, readTextJS(strings.TrimSpace(selector), maxReadPageText), defaultEvalTimeout)
	if err != nil {
		return "", err
	}
	var text string
	if err := json.Unmarshal(raw, &text); err != nil {
		return "", fmt.Errorf("The page returned no text.")
	}
	return text, nil
}

// Act performs a page interaction and reports what it changed: the new url
// and title if they changed, console errors it caused, and loading when the
// page was still loading afterwards.
func (m *Manager) Act(tabID string, req ActRequest) (map[string]any, error) {
	body, err := actJS(req)
	if err != nil {
		return nil, err
	}
	m.mu.Lock()
	before, ok := m.tabs[tabID]
	var startURL, startTitle string
	var startErrors int
	if ok {
		startURL, startTitle = before.URL, before.Title
		startErrors = m.consoleErrorCount(tabID)
	}
	m.mu.Unlock()
	if !ok {
		return nil, errNoTab(tabID)
	}
	raw, err := m.eval(tabID, body, defaultEvalTimeout)
	if err != nil {
		return nil, err
	}
	out := map[string]any{}
	if len(raw) > 0 && string(raw) != "null" {
		_ = json.Unmarshal(raw, &out)
	}
	out["ok"] = true
	time.Sleep(actSettle)
	m.mu.Lock()
	defer m.mu.Unlock()
	after, ok := m.tabs[tabID]
	if !ok {
		return out, nil
	}
	if after.URL != startURL {
		out["url"] = after.URL
	}
	if after.Title != startTitle {
		out["title"] = after.Title
	}
	if after.Loading {
		out["loading"] = true
	}
	if n := m.consoleErrorCount(tabID); n > startErrors {
		var errs []string
		for _, e := range m.logsFor(tabID).console {
			if e.Level == "error" {
				errs = append(errs, e.Text)
			}
		}
		if len(errs) > n-startErrors {
			errs = errs[len(errs)-(n-startErrors):]
		}
		out["consoleErrors"] = errs
	}
	return out, nil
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
			raw, err := m.eval(tabID, waitCheckJS(q.Text, q.Selector), 3*time.Second)
			if err == nil {
				var res struct {
					Matched bool `json:"matched"`
				}
				if json.Unmarshal(raw, &res) == nil && res.Matched {
					return map[string]any{"matched": true, "url": t.URL}, nil
				}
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
}

// Screenshot saves a PNG of the visible page, or of one element, and
// returns its path.
func (m *Manager) Screenshot(tabID string, o ScreenshotOptions) (string, error) {
	surface, err := m.surfaceFor(tabID)
	if err != nil {
		return "", err
	}
	var clip *Rect
	if strings.TrimSpace(o.Ref) != "" || strings.TrimSpace(o.Selector) != "" {
		raw, err := m.eval(tabID, elementRectJS(strings.TrimSpace(o.Ref), strings.TrimSpace(o.Selector)), defaultEvalTimeout)
		if err != nil {
			return "", err
		}
		var r Rect
		if err := json.Unmarshal(raw, &r); err != nil || r.W < 1 || r.H < 1 {
			return "", fmt.Errorf("That element has no size on screen.")
		}
		t, _ := m.Get(tabID)
		zoom := t.Zoom
		if zoom <= 0 {
			zoom = 1
		}
		clip = &Rect{X: r.X * zoom, Y: r.Y * zoom, W: r.W * zoom, H: r.H * zoom}
	}
	dir := ScreenshotDir()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	path := filepath.Join(dir, fmt.Sprintf("%s-%d.png", shortID(tabID), time.Now().UnixMilli()))
	if err := surface.Screenshot(tabID, path, clip); err != nil {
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

// SyncPins renders numbered badges on the page for every element note on tabID.
func (m *Manager) SyncPins(tabID string) error {
	notes := m.Notes(tabID)
	pins := make([]notePin, 0, len(notes))
	for i, n := range notes {
		if strings.TrimSpace(n.Element.Selector) == "" {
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
	raw, err := m.eval(tabID, annotateJS(req, id), defaultEvalTimeout)
	if err != nil {
		return AnnotationView{}, err
	}
	view := AnnotationView{ID: id, Ref: req.Ref, Selector: req.Selector, Label: req.Label, Color: req.Color}
	if len(raw) > 0 && string(raw) != "null" {
		_ = json.Unmarshal(raw, &view)
		if view.ID == "" {
			view.ID = id
		}
		if view.Label == "" {
			view.Label = req.Label
		}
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
