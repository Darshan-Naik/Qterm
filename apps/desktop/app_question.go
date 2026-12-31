package main

import (
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/wailsapp/wails/v3/pkg/application"
)

// Asks in the app's own window, with its own dialog. When there is no window to
// ask in, or its page doesn't answer, the caller falls back on the system's
// dialog, so a page that has stopped working can't keep the app open.

// questionSeenWithin is how long the page has to say it has the question up.
const questionSeenWithin = 1500 * time.Millisecond

// questionEvent carries an AppQuestion.
const questionEvent = "app:question"

// AppQuestion is something the app has to ask the user.
type AppQuestion struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description,omitempty"`
	// Items is what it is about, a line each: the agents a quit would stop.
	Items        []string `json:"items,omitempty"`
	ConfirmLabel string   `json:"confirmLabel"`
	CancelLabel  string   `json:"cancelLabel,omitempty"`
	Destructive  bool     `json:"destructive,omitempty"`
	// Careful starts on Cancel, so Return alone never agrees: for what someone
	// other than the user set off.
	Careful bool `json:"careful,omitempty"`
	// Remember offers a box to tick, by this label.
	Remember string `json:"remember,omitempty"`
	// Unsaved asks instead what to do with these: save, discard or cancel. The
	// page words that one itself.
	Unsaved []UnsavedFile `json:"unsaved,omitempty"`
}

// AppAnswer is what the user said to one.
type AppAnswer struct {
	OK       bool `json:"ok"`
	Remember bool `json:"remember,omitempty"`
	// Unsaved is the answer about unsaved files.
	Unsaved string `json:"unsaved,omitempty"`
}

type openQuestion struct {
	seen   chan struct{}
	answer chan AppAnswer
	gone   chan struct{}
}

type appQuestions struct {
	mu   sync.Mutex
	open map[string]*openQuestion
	// say puts a question to the page; a stand-in for it in tests.
	say func(AppQuestion) bool
}

// askInWindow puts a question to the user and waits. False when nobody could
// be asked. Never from the main thread: the answer comes back through it.
func (a *App) askInWindow(q AppQuestion) (AppAnswer, bool) {
	q.ID = uuid.NewString()
	open := &openQuestion{seen: make(chan struct{}, 1), answer: make(chan AppAnswer, 1), gone: make(chan struct{}, 1)}
	a.questions.mu.Lock()
	if a.questions.open == nil {
		a.questions.open = map[string]*openQuestion{}
	}
	a.questions.open[q.ID] = open
	say := a.questions.say
	a.questions.mu.Unlock()
	defer func() {
		a.questions.mu.Lock()
		delete(a.questions.open, q.ID)
		a.questions.mu.Unlock()
	}()
	if say == nil {
		say = a.sayQuestion
	}
	if !say(q) {
		return AppAnswer{}, false
	}
	unseen := time.NewTimer(questionSeenWithin)
	defer unseen.Stop()
	select {
	case <-open.seen:
	case ans := <-open.answer:
		return ans, true
	case <-open.gone:
		return AppAnswer{}, false
	case <-unseen.C:
		return AppAnswer{}, false
	}
	select {
	case ans := <-open.answer:
		return ans, true
	case <-open.gone:
		return AppAnswer{}, false
	}
}

func (a *App) sayQuestion(q AppQuestion) bool {
	if a.app == nil {
		return false
	}
	// Only the main window follows it.
	a.emit(questionEvent, q)
	application.InvokeAsync(a.revealWindow)
	return true
}

func (a *App) openQuestion(id string) *openQuestion {
	a.questions.mu.Lock()
	defer a.questions.mu.Unlock()
	return a.questions.open[id]
}

// AppQuestionSeen: the page has it, and will answer.
func (a *App) AppQuestionSeen(id string) {
	if q := a.openQuestion(id); q != nil {
		select {
		case q.seen <- struct{}{}:
		default:
		}
	}
}

// AnswerAppQuestion is the user's answer.
func (a *App) AnswerAppQuestion(id string, answer AppAnswer) {
	if q := a.openQuestion(id); q != nil {
		select {
		case q.answer <- answer:
		default:
		}
	}
}

// AppQuestionsReady: a page just loaded. Whatever the one before it was asked
// went with it.
func (a *App) AppQuestionsReady() {
	a.questions.mu.Lock()
	defer a.questions.mu.Unlock()
	for _, q := range a.questions.open {
		select {
		case q.gone <- struct{}{}:
		default:
		}
	}
}
