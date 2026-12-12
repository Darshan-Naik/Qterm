//go:build darwin

package webkit

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework Cocoa -framework WebKit -framework QuartzCore
#include <stdlib.h>
#include "webkit_darwin.h"
*/
import "C"

import (
	"encoding/json"
	"fmt"
	"sync"
	"sync/atomic"
	"time"
	"unsafe"
)

// Supported reports whether tabs can be shown as native views in the panel.
func Supported() bool { return true }

var (
	handlerMu sync.RWMutex
	handler   Handler

	callSeq atomic.Int64
	callsMu sync.Mutex
	calls   = map[int64]chan callResult{}

	// Callbacks arrive on the main thread; a single worker hands them to the
	// handler in order so nothing blocks AppKit.
	events = make(chan func(), 512)
)

type callResult struct {
	value string
	err   string
}

func init() {
	go func() {
		for fn := range events {
			fn()
		}
	}()
}

// SetHandler receives page state, messages and window events.
func SetHandler(h Handler) {
	handlerMu.Lock()
	handler = h
	handlerMu.Unlock()
}

func currentHandler() Handler {
	handlerMu.RLock()
	defer handlerMu.RUnlock()
	return handler
}

func post(fn func()) {
	select {
	case events <- fn:
	default:
		// Never block the main thread; a dropped progress tick is harmless.
	}
}

func withCStrings(fn func(c []*C.char), s ...string) {
	cs := make([]*C.char, len(s))
	for i, v := range s {
		cs[i] = C.CString(v)
	}
	defer func() {
		for _, c := range cs {
			C.free(unsafe.Pointer(c))
		}
	}()
	fn(cs)
}

// SetHost names the window tab views are laid over (an NSWindow pointer).
func SetHost(nsWindow unsafe.Pointer) {
	if nsWindow == nil {
		return
	}
	C.QBWSetHost(nsWindow)
}

// Create makes the tab's view (hidden) and starts loading url.
func Create(tabID, url, userAgent string) {
	withCStrings(func(c []*C.char) {
		C.QBWCreate(c[0], c[1], c[2], c[3])
	}, tabID, url, PageScript, userAgent)
}

// Show places the tab over r and hides every other docked tab.
func Show(tabID string, r Rect) {
	withCStrings(func(c []*C.char) {
		C.QBWShow(c[0], C.double(r.X), C.double(r.Y), C.double(r.W), C.double(r.H), C.double(r.ViewportW), C.double(r.ViewportH))
	}, tabID)
}

// Hide hides one docked tab.
func Hide(tabID string) {
	withCStrings(func(c []*C.char) { C.QBWHide(c[0]) }, tabID)
}

// HideAll hides every docked tab.
func HideAll() { C.QBWHideAll() }

// Load navigates the tab.
func Load(tabID, url string) {
	withCStrings(func(c []*C.char) { C.QBWLoad(c[0], c[1]) }, tabID, url)
}

// Run sends a history or loading command.
func Run(tabID string, cmd Command) {
	withCStrings(func(c []*C.char) { C.QBWCommand(c[0], C.int(cmd)) }, tabID)
}

// Destroy removes the tab's view and window.
func Destroy(tabID string) {
	withCStrings(func(c []*C.char) { C.QBWDestroy(c[0]) }, tabID)
}

// SetZoom sets the page zoom (1 is 100%).
func SetZoom(tabID string, zoom float64) {
	withCStrings(func(c []*C.char) { C.QBWSetZoom(c[0], C.double(zoom)) }, tabID)
}

// SetUserAgent overrides the user agent; empty restores the default.
func SetUserAgent(tabID, ua string) {
	withCStrings(func(c []*C.char) { C.QBWSetUserAgent(c[0], c[1]) }, tabID, ua)
}

// PopOut moves the live view into its own window.
func PopOut(tabID, title string) {
	withCStrings(func(c []*C.char) { C.QBWPopOut(c[0], c[1]) }, tabID, title)
}

// Dock closes the tab's own window and returns the view to the app.
func Dock(tabID string) {
	withCStrings(func(c []*C.char) { C.QBWDock(c[0]) }, tabID)
}

func await(id int64, timeout time.Duration) (string, error) {
	callsMu.Lock()
	ch := calls[id]
	callsMu.Unlock()
	defer func() {
		callsMu.Lock()
		delete(calls, id)
		callsMu.Unlock()
	}()
	select {
	case res := <-ch:
		if res.err != "" {
			return "", fmt.Errorf("%s", res.err)
		}
		return res.value, nil
	case <-time.After(timeout):
		return "", fmt.Errorf("Timed out waiting for the page.")
	}
}

func newCall() int64 {
	id := callSeq.Add(1)
	callsMu.Lock()
	calls[id] = make(chan callResult, 1)
	callsMu.Unlock()
	return id
}

// Eval runs body as an async function in the page and returns its JSON value.
// pageWorld runs it beside the page's own scripts; otherwise it runs in an
// isolated world that shares the DOM but not the page's globals.
func Eval(tabID, body string, pageWorld bool, timeout time.Duration) (json.RawMessage, error) {
	js := "const __v = await (async () => {\n" + body + "\n})();\nreturn JSON.stringify(__v === undefined ? null : __v);"
	id := newCall()
	withCStrings(func(c []*C.char) {
		C.QBWEval(c[0], c[1], C.bool(pageWorld), C.longlong(id))
	}, tabID, js)
	out, err := await(id, timeout)
	if err != nil {
		return nil, err
	}
	if out == "" {
		out = "null"
	}
	return json.RawMessage(out), nil
}

// Snapshot writes a PNG of the visible page (or clip, in page points) to path.
func Snapshot(tabID, path string, clip *Rect, timeout time.Duration) error {
	var x, y, w, h float64
	if clip != nil {
		x, y, w, h = clip.X, clip.Y, clip.W, clip.H
	}
	id := newCall()
	withCStrings(func(c []*C.char) {
		C.QBWSnapshot(c[0], c[1], C.double(x), C.double(y), C.double(w), C.double(h), C.longlong(id))
	}, tabID, path)
	_, err := await(id, timeout)
	return err
}

// Find highlights the next match of text and reports whether there was one.
func Find(tabID, text string, backwards bool) (bool, error) {
	id := newCall()
	withCStrings(func(c []*C.char) {
		C.QBWFind(c[0], c[1], C.bool(backwards), C.longlong(id))
	}, tabID, text)
	out, err := await(id, 5*time.Second)
	return out == "true", err
}

//export qbwOnResult
func qbwOnResult(callID C.longlong, result *C.char, errText *C.char) {
	res := callResult{value: C.GoString(result), err: C.GoString(errText)}
	callsMu.Lock()
	ch := calls[int64(callID)]
	callsMu.Unlock()
	if ch != nil {
		select {
		case ch <- res:
		default:
		}
	}
}

//export qbwOnState
func qbwOnState(tabID, url, title *C.char, loading C.int, progress C.double, canBack, canFwd, finished C.int) {
	id := C.GoString(tabID)
	st := State{
		URL:          C.GoString(url),
		Title:        C.GoString(title),
		Loading:      loading != 0,
		Progress:     float64(progress),
		CanGoBack:    canBack != 0,
		CanGoForward: canFwd != 0,
		Finished:     finished != 0,
	}
	post(func() {
		if h := currentHandler(); h != nil {
			h.State(id, st)
		}
	})
}

//export qbwOnMessage
func qbwOnMessage(tabID *C.char, trusted C.int, body *C.char) {
	id, raw, ok := C.GoString(tabID), C.GoString(body), trusted != 0
	post(func() {
		if h := currentHandler(); h != nil {
			h.Message(id, ok, raw)
		}
	})
}

//export qbwOnOpenWindow
func qbwOnOpenWindow(tabID, url *C.char) {
	id, u := C.GoString(tabID), C.GoString(url)
	post(func() {
		if h := currentHandler(); h != nil {
			h.OpenWindow(id, u)
		}
	})
}

//export qbwOnClosed
func qbwOnClosed(tabID *C.char) {
	id := C.GoString(tabID)
	post(func() {
		if h := currentHandler(); h != nil {
			h.WindowClosed(id)
		}
	})
}

//export qbwOnLoadFailed
func qbwOnLoadFailed(tabID, url, errText *C.char) {
	id, u, e := C.GoString(tabID), C.GoString(url), C.GoString(errText)
	post(func() {
		if h := currentHandler(); h != nil {
			h.LoadFailed(id, u, e)
		}
	})
}

//export qbwAllowNavigation
func qbwAllowNavigation(tabID, url *C.char, mainFrame C.int) C.int {
	h := currentHandler()
	if h == nil {
		return 1
	}
	return C.int(h.AllowNavigation(C.GoString(tabID), C.GoString(url), mainFrame != 0))
}
