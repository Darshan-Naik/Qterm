// Package webkit shows built-in browser tabs as native web views laid over the
// app window (macOS). Other platforms report Supported() == false.
package webkit

// Rect is a placement in the app page's CSS pixels. ViewportW/H is that page's
// viewport, so the native side can map it onto the window whatever the zoom.
type Rect struct {
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
	W         float64 `json:"w"`
	H         float64 `json:"h"`
	ViewportW float64 `json:"viewportW"`
	ViewportH float64 `json:"viewportH"`
}

// State is a tab's live page state, reported on every change.
type State struct {
	URL          string
	Title        string
	Loading      bool
	Progress     float64
	CanGoBack    bool
	CanGoForward bool
	// Finished is set when a navigation finished or failed.
	Finished bool
}

// Command is a history or loading action.
type Command int

const (
	Back Command = iota
	Forward
	Reload
	Stop
	HardReload
)

// Navigation verdicts from Handler.AllowNavigation.
const (
	Block = 0
	Allow = 1
)

// Handler receives events from the native views. Calls arrive in order on one
// goroutine, except AllowNavigation, which runs on the main thread and must
// return at once.
type Handler interface {
	State(tabID string, st State)
	// Message is a JSON string a page script posted; trusted is false when
	// the page itself could have sent it.
	Message(tabID string, trusted bool, raw string)
	OpenWindow(tabID, url string)
	// MediaRequest is a page (at origin, as WebKit knows it) asking for the
	// camera or microphone; settle must be called once.
	MediaRequest(tabID, origin string, camera, microphone bool, settle func(allow bool))
	WindowClosed(tabID string)
	LoadFailed(tabID, url, errText string)
	DownloadFinished(tabID, filename, path, errText string)
	AllowNavigation(tabID, url string, mainFrame bool) int
}
