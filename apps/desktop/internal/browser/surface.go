package browser

import (
	"encoding/json"
	"time"
)

// Surface drives the native view behind each tracked tab.
type Surface interface {
	// EnsurePage creates the tab's view (hidden) and loads url.
	EnsurePage(tabID, url, userAgent string) error
	// NavigatePage loads url in the tab.
	NavigatePage(tabID, url string) error
	// Command runs back, forward, reload, stop or hard-reload.
	Command(tabID string, cmd NavCommand) error
	// ClosePage destroys the tab's view.
	ClosePage(tabID string) error
	// Eval runs an async JS body and returns its JSON value. pageWorld runs it
	// beside the page's scripts; otherwise in an isolated world.
	Eval(tabID, body string, pageWorld bool, timeout time.Duration) (json.RawMessage, error)
	// Screenshot writes a PNG of the visible page, or of clip (page points).
	Screenshot(tabID, path string, clip *Rect) error
	// ScreenshotAll writes a PNG of the whole page, past what is on screen.
	ScreenshotAll(tabID, path string) error
	// ShowAgent draws an agent at work over the tab's page, never into it;
	// nil takes it away.
	ShowAgent(tabID string, view *AgentView)
	// HoldPage keeps the page visible to itself and drawn wherever it is:
	// behind another tab, or in a window that is covered or put away.
	HoldPage(tabID string, held bool)
	// SizePage sizes a page nobody is looking at; one on screen has the size
	// it is shown at.
	SizePage(tabID string, width, height int)
	// Find highlights the next match and reports whether there was one.
	Find(tabID, text string, backwards bool) (bool, error)
	SetZoom(tabID string, zoom float64) error
	SetUserAgent(tabID, ua string) error
	// PopOut moves the live page into its own window; Dock brings it back.
	PopOut(tabID, title string) error
	Dock(tabID string) error
}

// NavCommand is a history or loading action.
type NavCommand string

const (
	NavBack       NavCommand = "back"
	NavForward    NavCommand = "forward"
	NavReload     NavCommand = "reload"
	NavStop       NavCommand = "stop"
	NavHardReload NavCommand = "hard-reload"
)

// ParseNavCommand accepts the commands an agent or the panel may send.
func ParseNavCommand(s string) (NavCommand, bool) {
	switch NavCommand(s) {
	case NavBack, NavForward, NavReload, NavStop, NavHardReload:
		return NavCommand(s), true
	}
	return "", false
}

// OpenExternalFunc opens a URL in the host system browser.
type OpenExternalFunc func(url string) error
