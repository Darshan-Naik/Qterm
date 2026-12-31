package bots

import (
	"strings"
	"sync"
	"testing"
	"time"
)

type mailSink struct {
	mu   sync.Mutex
	busy bool
	got  []string
	ch   chan struct{}
}

func newMailSink() *mailSink { return &mailSink{ch: make(chan struct{}, 32)} }

func (s *mailSink) deliver(_, text string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	defer func() { s.ch <- struct{}{} }()
	if s.busy {
		return false
	}
	s.got = append(s.got, text)
	return true
}

func (s *mailSink) setBusy(busy bool) {
	s.mu.Lock()
	s.busy = busy
	s.mu.Unlock()
}

func (s *mailSink) wait(t *testing.T) {
	t.Helper()
	select {
	case <-s.ch:
	case <-time.After(2 * time.Second):
		t.Fatal("nothing was delivered")
	}
}

func (s *mailSink) messages() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.got...)
}

func TestMailroomJoinsNewsAndKeepsMessagesApart(t *testing.T) {
	sink := newMailSink()
	m := NewMailroom(20*time.Millisecond, sink.deliver, nil)
	defer m.Close()
	m.Tell("b", Mail{Text: "job one", JobID: "1"})
	m.Tell("b", Mail{Text: "question", Kind: MailMessage})
	m.Tell("b", Mail{Text: "job two", JobID: "2"})
	if u := m.Untold("b"); !u["1"] || !u["2"] {
		t.Fatalf("untold %v", u)
	}
	sink.wait(t)
	if got := sink.messages(); len(got) != 1 || got[0] != "job one\n\njob two" {
		t.Fatalf("news should go in together: %q", got)
	}
	if !m.Pending() {
		t.Fatal("the question is still waiting")
	}
	// The bot's turn ended.
	m.Schedule("b")
	sink.wait(t)
	if got := sink.messages(); len(got) != 2 || got[1] != "question" {
		t.Fatalf("got %q", got)
	}
	time.Sleep(10 * time.Millisecond)
	if m.Pending() || len(m.Untold("b")) != 0 {
		t.Fatal("nothing should be left")
	}
}

func TestMailroomHoldsUntilFree(t *testing.T) {
	sink := newMailSink()
	sink.setBusy(true)
	m := NewMailroom(5*time.Millisecond, sink.deliver, nil)
	defer m.Close()
	m.Tell("b", Mail{Text: "one"})
	sink.wait(t)
	time.Sleep(30 * time.Millisecond)
	if len(sink.ch) != 0 {
		t.Fatal("a busy bot must not be polled")
	}
	m.Tell("b", Mail{Text: "two"})
	sink.wait(t)
	sink.setBusy(false)
	m.Schedule("b")
	sink.wait(t)
	if got := strings.Join(sink.messages(), "|"); got != "one\n\ntwo" {
		t.Fatalf("got %q", got)
	}
}

func TestMailroomTriesAgainWhenTheTurnEndsMidDelivery(t *testing.T) {
	var m *Mailroom
	calls := make(chan int, 4)
	n := 0
	m = NewMailroom(time.Millisecond, func(botID, _ string) bool {
		n++
		calls <- n
		if n == 1 {
			// Busy when asked, free a moment later: the turn's end comes in
			// while the mail is out of the box.
			m.Schedule(botID)
			return false
		}
		return true
	}, nil)
	defer m.Close()
	m.Tell("b", Mail{Text: "x"})
	for want := 1; want <= 2; want++ {
		select {
		case <-calls:
		case <-time.After(2 * time.Second):
			t.Fatalf("delivery %d never came", want)
		}
	}
}

func TestMailroomForget(t *testing.T) {
	sink := newMailSink()
	m := NewMailroom(5*time.Millisecond, sink.deliver, nil)
	defer m.Close()
	m.Tell("b", Mail{Text: "x"})
	m.Forget("b")
	time.Sleep(25 * time.Millisecond)
	if len(sink.messages()) != 0 || m.Pending() {
		t.Fatal("a deleted bot gets no mail")
	}
}

func TestQuietTurnEnd(t *testing.T) {
	cases := []struct {
		part  SessionPart
		reply string
		quiet bool
	}{
		{PartNone, "", false},
		{PartNone, "—", false},
		{PartKept, "Everything passed.", true},
		{PartBot, "—", true},
		{PartBot, "", true},
		{PartBot, "PR 12 is ready to merge.", false},
	}
	for _, c := range cases {
		if got := QuietTurnEnd(c.part, c.reply); got != c.quiet {
			t.Errorf("QuietTurnEnd(%v, %q) = %v", c.part, c.reply, got)
		}
	}
}

func TestIsJobNews(t *testing.T) {
	job := FormatJobMessage(JobMessageDone, "Lint", "api", "j1", "Clean.")
	follow := FormatFollowMessage(FollowFinished, "Fix", "web", "s1", "Done.")
	for _, text := range []string{job, follow, HandOverMessage(), job + "\n\n" + follow} {
		if !IsJobNews(text) {
			t.Errorf("should be news: %q", text)
		}
	}
	for _, text := range []string{"hello", FormatPeerMessage("Ops", "b2", "Free?", "bot"), FormatSessionMessage("Fix", "s1", "Seen it?")} {
		if IsJobNews(text) {
			t.Errorf("should not be news: %q", text)
		}
	}
}

func TestResultsOfOneTurnWaitForEachOther(t *testing.T) {
	sink := newMailSink()
	var mu sync.Mutex
	going := true
	m := NewMailroom(time.Millisecond, sink.deliver, func(_, batch string) bool {
		mu.Lock()
		defer mu.Unlock()
		return going && batch == "t1"
	})
	defer m.Close()
	m.Tell("b", Mail{Text: "one", JobID: "1", Batch: "t1"})
	time.Sleep(15 * time.Millisecond)
	if len(sink.messages()) != 0 || !m.Untold("b")["1"] {
		t.Fatalf("held for the others: %q", sink.messages())
	}
	// What went wrong isn't held, and goes without what is.
	m.Tell("b", Mail{Text: "failed", JobID: "2"})
	sink.wait(t)
	if got := sink.messages(); len(got) != 1 || got[0] != "failed" {
		t.Fatalf("got %q", got)
	}
	mu.Lock()
	going = false
	mu.Unlock()
	m.Tell("b", Mail{Text: "two", JobID: "3", Batch: "t1"})
	sink.wait(t)
	if got := sink.messages(); len(got) != 2 || got[1] != "one\n\ntwo" {
		t.Fatalf("one reply for one ask: %q", got)
	}
}

func TestAResultIsHeldOnlySoLong(t *testing.T) {
	sink := newMailSink()
	m := NewMailroom(time.Millisecond, sink.deliver, func(string, string) bool { return true })
	m.hold = 20 * time.Millisecond
	defer m.Close()
	m.Tell("b", Mail{Text: "quick", Batch: "t1"})
	sink.wait(t)
	if got := sink.messages(); len(got) != 1 {
		t.Fatalf("a slow job kept it back: %q", got)
	}
}
