package main

import (
	"sort"
	"sync"

	"qterm/internal/appwin"
)

// panelTabs is what passes between windows as a tab moves from one to another:
// each window is a page of its own, and shares no memory.
type panelTabs struct {
	mu   sync.Mutex
	text map[string]string // tab id → its unsaved text, until the other window takes it
	done map[string]bool   // windows whose page has nothing left to hand back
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

// HandedText is what TakeHandedText found.
type HandedText struct {
	Found bool   `json:"found"`
	Text  string `json:"text"`
}

// HandOverText keeps a tab's unsaved text for the window it is moving to.
func (a *App) HandOverText(tabID, text string) {
	a.panelTabs.mu.Lock()
	defer a.panelTabs.mu.Unlock()
	if a.panelTabs.text == nil {
		a.panelTabs.text = map[string]string{}
	}
	a.panelTabs.text[tabID] = text
}

// TakeHandedText gives a tab's text to the window it moved to, once.
func (a *App) TakeHandedText(tabID string) HandedText {
	a.panelTabs.mu.Lock()
	defer a.panelTabs.mu.Unlock()
	text, ok := a.panelTabs.text[tabID]
	delete(a.panelTabs.text, tabID)
	return HandedText{Found: ok, Text: text}
}

// DiscardPanelWindow really closes a tab's window. Closing it by hand only
// hides it, so its page can hand back what it holds; the page asks for this
// once it has.
func (a *App) DiscardPanelWindow(kind string) {
	base, windowKey, _, ok := parsePanelKey(kind)
	if !ok || base != appwin.Tab || a.windows == nil {
		return
	}
	a.panelTabs.release(windowKey, true)
	a.windows.Close(windowKey)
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

// OpenPanelWindows are the keys of the panel windows on screen.
func (a *App) OpenPanelWindows() []string {
	out := []string{}
	if a.app == nil {
		return out
	}
	for _, w := range a.app.Window.GetAll() {
		if _, key, _, ok := parsePanelKey(w.Name()); ok && w.IsVisible() {
			out = append(out, key)
		}
	}
	sort.Strings(out)
	return out
}
