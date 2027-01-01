package hostlink

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type service struct{ typed []string }

func (s *service) Add(a, b int) int                  { return a + b }
func (s *service) Two() (string, int)                { return "x", 2 }
func (s *service) Fails() (string, error)            { return "no", errors.New("nope") }
func (s *service) Nothing()                          {}
func (s *service) Panics() string                    { panic("boom") }
func (s *service) Slow() string                      { time.Sleep(200 * time.Millisecond); return "slow" }
func (s *service) WriteSession(_, data string) error { s.typed = append(s.typed, data); return nil }
func (s *service) ServiceStartup() error             { return nil }

func arg(v any) json.RawMessage { raw, _ := json.Marshal(v); return raw }

// pair connects a client to a host whose login script prints first.
func pair(t *testing.T, svc *service, onEvent func(string, json.RawMessage)) (*Host, *Client) {
	t.Helper()
	a, b := net.Pipe()
	h := NewHost(Hello{Name: "box", Version: "1"}, MethodsOf(svc).Call)
	go func() {
		_, _ = io.WriteString(a, "Welcome to box!\n\x00qterm-ho")
		h.Serve(a)
	}()
	if onEvent == nil {
		onEvent = func(string, json.RawMessage) {}
	}
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	c, err := Dial(ctx, b, onEvent)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close(); h.Close() })
	return h, c
}

func TestCalls(t *testing.T) {
	_, c := pair(t, &service{}, nil)
	if c.Hello.Name != "box" || c.Hello.Protocol != Protocol {
		t.Fatalf("hello = %+v", c.Hello)
	}
	for _, tc := range []struct {
		method string
		args   []json.RawMessage
		want   string
		fails  string
	}{
		{"Add", []json.RawMessage{arg(2), arg(3)}, "5", ""},
		{"Two", nil, `["x",2]`, ""},
		{"Nothing", nil, "", ""},
		{"Fails", nil, "", "nope"},
		{"Panics", nil, "", "boom"},
		{"Missing", nil, "", "no Missing"},
		{"ServiceStartup", nil, "", "no ServiceStartup"},
		{"Add", []json.RawMessage{arg(2)}, "", "expects 2"},
		{"Add", []json.RawMessage{arg("a"), arg(1)}, "", "argument 1"},
	} {
		got, err := c.Call(t.Context(), tc.method, tc.args...)
		if tc.fails != "" {
			if err == nil || !strings.Contains(err.Error(), tc.fails) {
				t.Errorf("%s: err = %v, want %q", tc.method, err, tc.fails)
			}
			continue
		}
		if err != nil || string(got) != tc.want {
			t.Errorf("%s = %s, %v; want %s", tc.method, got, err, tc.want)
		}
	}
}

func TestSlowCallHoldsNothingUp(t *testing.T) {
	_, c := pair(t, &service{}, nil)
	slow, err := c.Start("Slow")
	if err != nil {
		t.Fatal(err)
	}
	began := time.Now()
	if _, err := c.Call(t.Context(), "Add", arg(1), arg(1)); err != nil {
		t.Fatal(err)
	}
	if took := time.Since(began); took > 150*time.Millisecond {
		t.Errorf("a quick call waited %s for a slow one", took)
	}
	if got, err := slow(t.Context()); err != nil || string(got) != `"slow"` {
		t.Errorf("slow = %s, %v", got, err)
	}
}

func TestTypingStaysInOrder(t *testing.T) {
	svc := &service{}
	_, c := pair(t, svc, nil)
	var want []string
	var last func(context.Context) (json.RawMessage, error)
	for i := range 200 {
		ch := string(rune('a' + i%26))
		want = append(want, ch)
		wait, err := c.Start("WriteSession", arg("s"), arg(ch))
		if err != nil {
			t.Fatal(err)
		}
		last = wait
	}
	if _, err := last(t.Context()); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(svc.typed, ""); got != strings.Join(want, "") {
		t.Errorf("typed %q", got)
	}
}

func TestLostConnectionFailsWhatIsWaiting(t *testing.T) {
	h, c := pair(t, &service{}, nil)
	wait, err := c.Start("Slow")
	if err != nil {
		t.Fatal(err)
	}
	h.Close()
	if _, err := wait(t.Context()); !errors.Is(err, ErrGone) {
		t.Errorf("err = %v, want ErrGone", err)
	}
	<-c.Done()
	if _, err := c.Call(t.Context(), "Nothing"); !errors.Is(err, ErrGone) {
		t.Errorf("after: err = %v, want ErrGone", err)
	}
}

func TestOutputIsLeftOutWhenTheLinkIsSlow(t *testing.T) {
	o := newOutbox()
	chunk := make([]byte, 64<<10)
	for range 100 {
		if !o.pushOutput("noisy", chunk) {
			t.Fatal("let go of a client for terminal output")
		}
	}
	if o.size > outboxSoft+len(chunk) {
		t.Fatalf("held %d bytes", o.size)
	}
	o.push([]byte("kept"))
	pr, pw := io.Pipe()
	go o.drain(pw)
	seen := make(chan string, 1)
	go func() {
		var all strings.Builder
		buf := make([]byte, 64<<10)
		for {
			n, err := pr.Read(buf)
			all.Write(buf[:n])
			if s := all.String(); strings.Contains(s, PtyBehindEvent) && strings.Contains(s, "kept") {
				seen <- s
				return
			}
			if err != nil {
				return
			}
		}
	}()
	select {
	case s := <-seen:
		if !strings.Contains(s, "noisy") {
			t.Error("the terminal left behind wasn't named")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("never said the terminal fell behind")
	}
	o.close()
}

func TestSocketIsTheOwnersAlone(t *testing.T) {
	// A socket's path has to be short; t.TempDir's isn't on a Mac.
	dir, err := os.MkdirTemp("/tmp", "hl")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	h := NewHost(Hello{}, MethodsOf(&service{}).Call)
	if err := h.Listen(dir); err != nil {
		t.Fatal(err)
	}
	defer h.Close()
	for path, want := range map[string]os.FileMode{dir: 0o700, filepath.Join(dir, SocketName): 0o600} {
		st, err := os.Stat(path)
		if err != nil || st.Mode().Perm() != want {
			t.Errorf("%s: mode %v, %v; want %v", path, st.Mode().Perm(), err, want)
		}
	}
	events := make(chan string, 1)
	conn, err := net.Dial("unix", filepath.Join(dir, SocketName))
	if err != nil {
		t.Fatal(err)
	}
	c, err := Dial(t.Context(), conn, func(name string, data json.RawMessage) { events <- name + string(data) })
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	if _, err := c.Call(t.Context(), "Nothing"); err != nil {
		t.Fatal(err)
	}
	h.Publish("sessions:changed", nil)
	if got := <-events; got != "sessions:changednull" {
		t.Errorf("event = %q", got)
	}
}
