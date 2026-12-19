package pty

import (
	"strings"
	"sync"
	"testing"
	"time"
)

func applied(chunks ...string) Draft {
	d := newDraft()
	for _, c := range chunks {
		d.Apply([]byte(c))
	}
	return d
}

func TestDraftTracksTyping(t *testing.T) {
	cases := []struct {
		name  string
		in    []string
		text  string
		known bool
	}{
		{"typing", []string{"he", "llo"}, "hello", true},
		{"backspace utf8", []string{"héé", "\x7f"}, "hé", true},
		{"enter sends", []string{"hi\r", "next"}, "next", true},
		{"ctrl-c clears", []string{"abc\x03"}, "", true},
		{"short paste inline", []string{"a\x1b[200~bc\x1b[201~d"}, "abcd", true},
		{"multi-line paste", []string{"\x1b[200~a\nb\x1b[201~"}, "", false},
		{"arrow key", []string{"ab\x1b[D"}, "ab", false},
		{"ss3 arrow", []string{"ab\x1bOA"}, "ab", false},
		{"focus and shift-tab inert", []string{"ab\x1b[I\x1b[O\x1b[Z"}, "ab", true},
		{"esc on empty is interrupt", []string{"\x1b", "x"}, "x", true},
		{"esc on draft", []string{"x\x1b"}, "x", false},
		{"tab completion", []string{"ab\t"}, "ab", false},
		{"backslash newline", []string{"a\\\r"}, "a\\", false},
		{"unknown then sent", []string{"a\x1b[D", "\r", "b"}, "b", true},
	}
	for _, c := range cases {
		d := applied(c.in...)
		if d.Text() != c.text || d.Known() != c.known {
			t.Errorf("%s: got %q known=%v, want %q known=%v", c.name, d.Text(), d.Known(), c.text, c.known)
		}
	}
	long := "\x1b[200~" + strings.Repeat("x", maxInlinePaste+1) + "\x1b[201~"
	if d := applied(long); d.Known() {
		t.Error("long paste should not be replayable")
	}
	erased := applied("héllo")
	if got := string(erased.EraseSequence()); got != strings.Repeat("\x7f", 5) {
		t.Errorf("erase = %q", got)
	}
}

func TestPromptText(t *testing.T) {
	if PromptText("one line") != "one line" {
		t.Fatal("single line changed")
	}
	if got := PromptText("a\r\nb"); got != "\x1b[200~a\nb\x1b[201~" {
		t.Fatalf("got %q", got)
	}
}

type recorder struct {
	mu     sync.Mutex
	writes []string
}

func (r *recorder) write(b []byte) error {
	r.mu.Lock()
	r.writes = append(r.writes, string(b))
	r.mu.Unlock()
	return nil
}

func (r *recorder) all() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]string(nil), r.writes...)
}

func fastTimers(t *testing.T) {
	prevSubmit, prevPoll := submitDelay, draftPoll
	submitDelay, draftPoll = 5*time.Millisecond, 5*time.Millisecond
	t.Cleanup(func() { submitDelay, draftPoll = prevSubmit, prevPoll })
}

func waitIdle(t *testing.T, g *inputGate) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		g.mu.Lock()
		busy := g.delivering
		g.mu.Unlock()
		if !busy {
			return
		}
		time.Sleep(2 * time.Millisecond)
	}
	t.Fatal("delivery did not finish")
}

func alwaysAlive() bool { return true }

func TestSubmitErasesAndRetypesDraft(t *testing.T) {
	fastTimers(t)
	g := newInputGate()
	r := &recorder{}
	_ = g.userInput([]byte("half"), r.write)
	g.submit("do it", r.write, alwaysAlive)
	g.submit("then this", r.write, alwaysAlive)
	waitIdle(t, &g)
	got := strings.Join(r.all(), "|")
	want := "half|\x7f\x7f\x7f\x7f|do it|\r|half|\x7f\x7f\x7f\x7f|then this|\r|half"
	if got != want {
		t.Fatalf("writes = %q\nwant     %q", got, want)
	}
	if g.draft.Text() != "half" || !g.draft.Known() {
		t.Fatalf("draft after = %q known=%v", g.draft.Text(), g.draft.Known())
	}
}

func TestSubmitWaitsForUnknownDraft(t *testing.T) {
	fastTimers(t)
	g := newInputGate()
	r := &recorder{}
	_ = g.userInput([]byte("ab\x1b[D"), r.write)
	g.submit("prompt", r.write, alwaysAlive)
	time.Sleep(30 * time.Millisecond)
	if n := len(r.all()); n != 1 {
		t.Fatalf("prompt went in over an unknown draft: %q", r.all())
	}
	_ = g.userInput([]byte("\r"), r.write)
	waitIdle(t, &g)
	got := strings.Join(r.all(), "|")
	if got != "ab\x1b[D|\r|prompt|\r" {
		t.Fatalf("writes = %q", got)
	}
}

func TestKeystrokesDuringDeliveryAreHeld(t *testing.T) {
	prevSubmit, prevPoll := submitDelay, draftPoll
	submitDelay, draftPoll = 40*time.Millisecond, 5*time.Millisecond
	t.Cleanup(func() { submitDelay, draftPoll = prevSubmit, prevPoll })
	g := newInputGate()
	r := &recorder{}
	g.submit("prompt", r.write, alwaysAlive)
	time.Sleep(10 * time.Millisecond)
	_ = g.userInput([]byte("xy"), r.write)
	waitIdle(t, &g)
	got := strings.Join(r.all(), "|")
	if got != "prompt|\r|xy" {
		t.Fatalf("writes = %q", got)
	}
	if g.draft.Text() != "xy" {
		t.Fatalf("held keys not in draft: %q", g.draft.Text())
	}
}

func TestDeliveryStopsWhenSessionEnds(t *testing.T) {
	fastTimers(t)
	g := newInputGate()
	r := &recorder{}
	_ = g.userInput([]byte("a\x1b[D"), r.write)
	alive := true
	var mu sync.Mutex
	g.submit("never", r.write, func() bool { mu.Lock(); defer mu.Unlock(); return alive })
	time.Sleep(15 * time.Millisecond)
	mu.Lock()
	alive = false
	mu.Unlock()
	waitIdle(t, &g)
	if len(r.all()) != 1 {
		t.Fatalf("writes after end: %q", r.all())
	}
}

func BenchmarkDraftApplyKeystroke(b *testing.B) {
	d := newDraft()
	key := []byte("a")
	bs := []byte{0x7f}
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		d.Apply(key)
		d.Apply(bs)
	}
}
