//go:build darwin

// C bodies live in notify_darwin.m. Keep this preamble declarations-only:
// cgo copies it twice when //export is used, and Wails binding gen links both.
package notify

/*
#cgo LDFLAGS: -framework Cocoa -framework UserNotifications
#include <stdlib.h>

void QtermNotifyInit(void);
int QtermNotifyRequestAuth(int waitMs);
int QtermNotifyAuthStatus(void);
void QtermNotifyPost(const char *ident, const char *title, const char *from, const char *body, const char *sessionId, const char *approvalId, const char *answers, int silent);
void QtermNotifyRemove(const char *ident);
void QtermSetDockBadge(int count);
int QtermAppIsActive(void);
void QtermBringToFront(void);
*/
import "C"
import (
	"sync"
	"time"
	"unsafe"
)

var (
	activateMu     sync.Mutex
	onActivate     ActivateHandler
	onActiveChange func()
	onAnswer       AnswerHandler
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

//export qtermNotifyAnswered
func qtermNotifyAnswered(sessionID, approvalID, decision *C.char) {
	if sessionID == nil || approvalID == nil || decision == nil {
		return
	}
	sid, aid, answer := C.GoString(sessionID), C.GoString(approvalID), C.GoString(decision)
	activateMu.Lock()
	h := onAnswer
	activateMu.Unlock()
	if h == nil {
		return
	}
	bounce(func() { h(sid, aid, answer) })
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
	C.QtermNotifyRequestAuth(0)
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
	cFrom := C.CString(n.From)
	cBody := C.CString(n.Body)
	cSID := C.CString(n.SessionID)
	cAID := C.CString(n.ApprovalID)
	cAnswers := C.CString(string(n.Answers))
	defer C.free(unsafe.Pointer(cAnswers))
	defer C.free(unsafe.Pointer(cAID))
	defer C.free(unsafe.Pointer(cFrom))
	defer C.free(unsafe.Pointer(cIdent))
	defer C.free(unsafe.Pointer(cTitle))
	defer C.free(unsafe.Pointer(cBody))
	defer C.free(unsafe.Pointer(cSID))
	silent := C.int(0)
	if n.Silent {
		silent = 1
	}
	C.QtermNotifyPost(cIdent, cTitle, cFrom, cBody, cSID, cAID, cAnswers, silent)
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

func (darwinPoster) SetOnAnswer(h AnswerHandler) {
	activateMu.Lock()
	onAnswer = h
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

// refusalWait is how long macOS gets to turn a request down by itself.
const refusalWait = 500 * time.Millisecond

// AskAuth asks for permission to notify, and reports whether the user is being
// asked: false when macOS refused without a word to them.
func AskAuth() bool {
	return C.QtermNotifyRequestAuth(C.int(refusalWait.Milliseconds())) != 0
}

// AuthStatus reports whether macOS lets the app post notifications:
// "granted", "denied", "unset" (never asked) or "unknown".
func AuthStatus() string {
	switch int(C.QtermNotifyAuthStatus()) {
	case 0:
		return "granted"
	case 1:
		return "unset"
	case 2:
		return "denied"
	default:
		return "unknown"
	}
}
