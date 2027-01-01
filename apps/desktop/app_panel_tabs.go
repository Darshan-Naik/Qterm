package main

import (
	"sync"

	"qterm/internal/appwin"
)

// panelTabs is what passes between windows as a tab moves from one to another:
// each window is a page of its own, and shares no memory.
type panelTabs struct {
	mu   sync.Mutex
	text map[string]TextDraft // tab id → its unsaved text, until the other window takes it
	done map[string]bool      // windows whose page has nothing left to hand back
}

func (p *panelTabs) released(windowKey string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.done[windowKey]
}

func (p *panelTabs) release(windowKey string, on bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if !on {
		delete(p.done, windowKey)
		return
	}
	if p.done == nil {
		p.done = map[string]bool{}
	}
	p.done[windowKey] = true
}

// TextDraft is text being edited, on its way to another window: what is typed,
// what it was made from, and where its editor was left.
type TextDraft struct {
	Text    string `json:"text"`
	Saved   string `json:"saved"`
	Version string `json:"version"`
	// View is the editor's scroll, cursor and folds, for the page alone to read.
	View string `json:"view,omitempty"`
}

// HandedText is what TakeHandedText found.
type HandedText struct {
	Found bool      `json:"found"`
	Draft TextDraft `json:"draft"`
}

// HandOverText keeps a tab's unsaved text for the window it is moving to.
func (a *App) HandOverText(tabID string, draft TextDraft) {
	a.panelTabs.mu.Lock()
	defer a.panelTabs.mu.Unlock()
	if a.panelTabs.text == nil {
		a.panelTabs.text = map[string]TextDraft{}
	}
	a.panelTabs.text[tabID] = draft
}

// TakeHandedText gives a tab's text to the window it moved to, once.
func (a *App) TakeHandedText(tabID string) HandedText {
	a.panelTabs.mu.Lock()
	defer a.panelTabs.mu.Unlock()
	draft, ok := a.panelTabs.text[tabID]
	delete(a.panelTabs.text, tabID)
	return HandedText{Found: ok, Draft: draft}
}

// OpenTabInMain opens a tab in the main window's panes: one another window
// asked for, or one coming back from a window of its own. A line of 0 leaves
// the place in it alone.
func (a *App) OpenTabInMain(tabID string, line, column int) {
	if tabID == "" {
		return
	}
	a.emit("workspace:open-tab", map[string]any{"tab": tabID, "line": line, "column": column})
	_ = a.ShowNamedWindow(appwin.Main)
}
