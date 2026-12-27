package notify

// Note is a local user notification.
type Note struct {
	ID    string
	Title string
	Body  string
	// From is who it is from when that isn't the app itself.
	From      string
	SessionID string
	// An approval the banner can answer with Allow and Deny.
	ApprovalID string
	// Silent posts it without a sound.
	Silent bool
}

// ActivateHandler is called when the user clicks a notification.
type ActivateHandler func(sessionID string)

// AnswerHandler is called when the user answers an approval from its banner.
type AnswerHandler func(sessionID, approvalID string, allow bool)

// Poster delivers notifications and dock badge updates.
type Poster interface {
	RequestAuth()
	Post(n Note)
	Remove(ids ...string)
	SetBadge(count int)
	SetOnActivate(h ActivateHandler)
	SetOnAnswer(h AnswerHandler)
	SetOnActiveChange(h func())
	AppActive() bool
	BringToFront()
}

// New returns the platform poster (real on macOS, no-op elsewhere).
func New() Poster {
	return newPoster()
}

// bounce runs h after returning so //export callbacks never call Wails/AppKit
// on the same stack. A notification click can already be on main; syncing back
// to the main queue from that stack deadlocks and looks like a crash.
func bounce(h func()) {
	if h == nil {
		return
	}
	go h()
}
