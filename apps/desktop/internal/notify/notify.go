package notify

// Note is a local user notification.
type Note struct {
	ID    string
	Title string
	Body  string
	// From is who it is from when that isn't the app itself.
	From      string
	SessionID string
	// An approval, and which answers its banner offers.
	ApprovalID string
	Answers    Answers
	// Silent posts it without a sound.
	Silent bool
}

// ActivateHandler is called when the user clicks a notification.
type ActivateHandler func(sessionID string)

// Answers is what an approval's banner can be answered with, without opening
// the app. The values name the banner's category (notify_darwin.m).
type Answers string

const (
	AnswersNone   Answers = ""
	AnswersYesNo  Answers = "qterm.approval"
	AnswersAlways Answers = "qterm.approval.always"
	// AnswersInApp is for what isn't a yes or a no: it can only be turned down.
	AnswersInApp Answers = "qterm.approval.open"
)

// AnswerHandler is called when the user answers an approval from its banner:
// decision is allow, allow-always or deny.
type AnswerHandler func(sessionID, approvalID, decision string)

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
