package browser

import (
	"encoding/json"
	"time"
)

// Surface drives the in-app webview for a tracked tab.
// The app implements this with Wails v3 named windows.
type Surface interface {
	// EnsurePage creates or reuses the tab webview and loads url.
	EnsurePage(tabID, title, url string) error
	// NavigatePage loads url in an existing tab webview.
	NavigatePage(tabID, title, url string) error
	// FocusPage shows and focuses the tab webview.
	FocusPage(tabID string) error
	// ClosePage destroys the tab webview when present.
	ClosePage(tabID string) error
	// ReloadPage reloads the current page.
	ReloadPage(tabID string) error
	// Eval runs an async JS body in the tab and returns its JSON value.
	Eval(tabID, body string, timeout time.Duration) (json.RawMessage, error)
}

// OpenExternalFunc opens a URL in the host system browser.
type OpenExternalFunc func(url string) error
