//go:build darwin

// C bodies live in notify_darwin.m. Keep this preamble declarations-only:
// cgo copies it twice when //export is used, and Wails binding gen links both.
package notify

/*
#cgo LDFLAGS: -framework Cocoa -framework UserNotifications
#include <stdlib.h>

void QtermNotifyInit(void);
void QtermNotifyRequestAuth(void);
void QtermNotifyPost(const char *ident, const char *title, const char *body, const char *sessionId);
void QtermNotifyRemove(const char *ident);
void QtermSetDockBadge(int count);
int QtermAppIsActive(void);
void QtermBringToFront(void);
*/
import "C"
import (
	"sync"
	"unsafe"
)

var (
	activateMu     sync.Mutex
	onActivate     ActivateHandler
	onActiveChange func()
)

//export qtermNotifyActivated
func qtermNotifyActivated(sessionID *C.char) {
	sid := ""
	if sessionID != nil {
		sid = C.GoString(sessionID)
	}
	activateMu.Lock()
	h := onActivate
	activateMu.Unlock()
	if h == nil {
		return
	}
	bounce(func() { h(sid) })
}

//export qtermAppActiveChanged
func qtermAppActiveChanged() {
	activateMu.Lock()
	h := onActiveChange
	activateMu.Unlock()
	if h == nil {
		return
	}
	bounce(h)
}

type darwinPoster struct{}

func newPoster() Poster {
	C.QtermNotifyInit()
	return darwinPoster{}
}

func (darwinPoster) RequestAuth() {
	C.QtermNotifyRequestAuth()
}

func (darwinPoster) Post(n Note) {
	ident := n.ID
	if ident == "" {
		ident = n.SessionID
	}
	if ident == "" {
		ident = "qterm"
	}
	cIdent := C.CString(ident)
	cTitle := C.CString(n.Title)
	cBody := C.CString(n.Body)
	cSID := C.CString(n.SessionID)
	defer C.free(unsafe.Pointer(cIdent))
	defer C.free(unsafe.Pointer(cTitle))
	defer C.free(unsafe.Pointer(cBody))
	defer C.free(unsafe.Pointer(cSID))
	C.QtermNotifyPost(cIdent, cTitle, cBody, cSID)
}

func (darwinPoster) Remove(ids ...string) {
	for _, id := range ids {
		if id == "" {
			continue
		}
		cIdent := C.CString(id)
		C.QtermNotifyRemove(cIdent)
		C.free(unsafe.Pointer(cIdent))
	}
}

func (darwinPoster) SetBadge(count int) {
	C.QtermSetDockBadge(C.int(count))
}

func (darwinPoster) SetOnActivate(h ActivateHandler) {
	activateMu.Lock()
	onActivate = h
	activateMu.Unlock()
}

func (darwinPoster) SetOnActiveChange(h func()) {
	activateMu.Lock()
	onActiveChange = h
	activateMu.Unlock()
}

func (darwinPoster) AppActive() bool {
	return C.QtermAppIsActive() != 0
}

func (darwinPoster) BringToFront() {
	C.QtermBringToFront()
}
