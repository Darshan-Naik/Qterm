// Package notch runs the status island around the camera housing of a
// MacBook's screen: which alert it shows, when it opens, when it takes the
// mouse and the keyboard, and what each screen's panel should draw.
//
// It knows nothing of windows or AppKit. A Desk opens the panels and says
// where the pointer is (see the panel package), and a Feed says what the
// agents are doing.
package notch

import (
	"qterm/internal/chat"
	"qterm/internal/config"
)

// Mode is how much the notch shows: one of the config.Notch* values.
type Mode string

const (
	Always        Mode = config.NotchAlways
	Notifications Mode = config.NotchNotifications
	Off           Mode = config.NotchOff
)

// Kind is what an alert is about, which decides its look and how long it stays.
type Kind string

const (
	KindApproval Kind = "approval"
	KindInput    Kind = "input"
	KindDone     Kind = "done"
	KindInfo     Kind = "info"
	KindError    Kind = "error"
)

// Tone is how strongly an action is drawn.
type Tone string

const (
	TonePrimary Tone = "primary"
	ToneDanger  Tone = "danger"
	ToneNeutral Tone = "neutral"
)

// ReplyState is where the reply box on an alert is. Typing has the keyboard;
// held keeps a half-written reply up without it.
type ReplyState string

const (
	ReplyClosed ReplyState = "closed"
	ReplyHeld   ReplyState = "held"
	ReplyTyping ReplyState = "typing"
)

// Row is one agent session.
type Row struct {
	SessionID string `json:"sessionId"`
	Name      string `json:"name"`
	Project   string `json:"project,omitempty"`
	Color     string `json:"color,omitempty"`
}

// Activity is what the agents are doing, each list newest first.
type Activity struct {
	Waiting []Row `json:"waiting"`
	Running []Row `json:"running"`
	Done    []Row `json:"done"`
}

// Feed is where activity comes from. Subscribe's callback says only that
// something changed; it may come in bursts and from any goroutine.
type Feed interface {
	Activity() Activity
	Subscribe(changed func()) (stop func())
}

// Bot is a bot and how its jobs are going.
type Bot struct {
	ID        string `json:"id"`
	SessionID string `json:"sessionId"`
	Name      string `json:"name"`
	Color     string `json:"color,omitempty"`
	Running   int    `json:"running"`
	Waiting   int    `json:"waiting"`
}

// Action is a button on an alert.
type Action struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Tone  Tone   `json:"tone"`
}

// ReplyBox is what an alert's reply box needs to know about its session.
type ReplyBox struct {
	// ProjectID is whose files it offers: a project's, or one of its worktrees'.
	ProjectID string `json:"projectId"`
	AdapterID string `json:"adapterId"`
	// Folder is where its agent runs, which may be a worktree.
	Folder string `json:"folder"`
	// Draft is text that couldn't be delivered, put back in the box.
	Draft string `json:"draft,omitempty"`
}

// Alert is a notice as a panel draws it.
type Alert struct {
	ID        string   `json:"id"`
	Kind      Kind     `json:"kind"`
	Title     string   `json:"title"`
	Body      string   `json:"body,omitempty"`
	Project   string   `json:"project,omitempty"`
	Color     string   `json:"color,omitempty"`
	SessionID string   `json:"sessionId,omitempty"`
	Actions   []Action `json:"actions"`
	// Request is what an approval is about, for the page to draw whole.
	Request   *chat.Approval `json:"request,omitempty"`
	Reply     *ReplyBox      `json:"reply,omitempty"`
	CreatedAt int64          `json:"createdAt"`
	// DurationMs is how long it stays by itself. 0 stays until dealt with.
	DurationMs int64 `json:"durationMs"`
}

// Housing is the camera housing a panel is drawn around.
type Housing struct {
	Width  int `json:"width"`
	Height int `json:"height"`
}

// Snapshot is everything one screen's panel draws.
type Snapshot struct {
	Housing Housing `json:"housing"`
	Mode    Mode    `json:"mode"`
	// Expanded shows the list of agents instead of the compact status.
	Expanded bool `json:"expanded"`
	// Alert is the one blooming out of the notch.
	Alert *Alert `json:"alert,omitempty"`
	// Held stops the alert's countdown while it is read or replied to.
	Held bool `json:"held"`
	// Pending are approvals still unanswered, kept after their alert shrank.
	Pending  []Alert  `json:"pending"`
	Activity Activity `json:"activity"`
	Bots     []Bot    `json:"bots"`
}

// NoticeAction is a button and what it does.
type NoticeAction struct {
	Label string
	Tone  Tone
	Run   func()
	// Opens: it leads to where the notice is dealt with, as a click on it does.
	Opens bool
}

// Notice is something to tell the user.
type Notice struct {
	// Tag replaces an earlier notice with the same one.
	Tag   string
	Kind  Kind
	Title string
	Body  string
	// Name is who it is from, for a word about them later.
	Name      string
	SessionID string
	Project   string
	Color     string
	Actions   []NoticeAction
	// Request is what an approval is about.
	Request *chat.Approval
	// Open is a click on the notice itself.
	Open func()
	// Send delivers what is typed in the reply box, which is there only when
	// this is set.
	Send  func(text string) error
	Reply ReplyBox
	// Force shows it while Qterm is in front too.
	Force bool
	// Transient lets an unanswered approval go with its alert.
	Transient bool
}
