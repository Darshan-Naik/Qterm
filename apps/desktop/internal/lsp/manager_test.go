package lsp

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// The test binary doubles as a tiny language server when this is set.
const fakeServerEnv = "QTERM_LSP_FAKE_SERVER"

func TestMain(m *testing.M) {
	if os.Getenv(fakeServerEnv) == "1" {
		runFakeServer()
		return
	}
	os.Exit(m.Run())
}

// runFakeServer answers every request with an empty result, enough for
// initialize and shutdown, and exits on "exit".
func runFakeServer() {
	in := bufio.NewReader(os.Stdin)
	for {
		length := 0
		for {
			line, err := in.ReadString('\n')
			if err != nil {
				return
			}
			line = strings.TrimSpace(line)
			if line == "" {
				break
			}
			if strings.HasPrefix(strings.ToLower(line), "content-length:") {
				length, _ = strconv.Atoi(strings.TrimSpace(line[len("content-length:"):]))
			}
		}
		body := make([]byte, length)
		if _, err := io.ReadFull(in, body); err != nil {
			return
		}
		var msg struct {
			ID     *int64 `json:"id"`
			Method string `json:"method"`
		}
		_ = json.Unmarshal(body, &msg)
		if msg.Method == "exit" {
			return
		}
		if msg.ID == nil {
			continue
		}
		out, _ := json.Marshal(map[string]interface{}{"jsonrpc": "2.0", "id": *msg.ID, "result": map[string]interface{}{}})
		fmt.Fprintf(os.Stdout, "Content-Length: %d\r\n\r\n%s", len(out), out)
	}
}

type fakeAdapter struct {
	resolves *atomic.Int32
	delay    time.Duration
}

func (fakeAdapter) id() string             { return "fake" }
func (fakeAdapter) languages() []string    { return []string{"fake"} }
func (fakeAdapter) detect() (bool, string) { return true, "" }
func (f fakeAdapter) resolve(_, _ string, onProgress func(string)) (LaunchSpec, error) {
	f.resolves.Add(1)
	onProgress("Installing fake…")
	time.Sleep(f.delay)
	exe, err := os.Executable()
	if err != nil {
		return LaunchSpec{}, err
	}
	return LaunchSpec{Command: exe, Env: []string{fakeServerEnv + "=1"}}, nil
}

func withFakeRegistry(t *testing.T, ad adapter) {
	t.Helper()
	prev := registry
	registry = []adapter{ad}
	t.Cleanup(func() { registry = prev })
}

func TestEnsureStartsOnceUnderConcurrency(t *testing.T) {
	var resolves atomic.Int32
	withFakeRegistry(t, fakeAdapter{resolves: &resolves, delay: 50 * time.Millisecond})
	m := NewManager(t.TempDir())
	var statesMu sync.Mutex
	var states []ServerState
	m.SetEmit(func(name string, data ...interface{}) {
		if name != "lsp:status" || len(data) == 0 {
			return
		}
		statesMu.Lock()
		states = append(states, data[0].(ServerStatus).State)
		statesMu.Unlock()
	})
	root := t.TempDir()

	var wg sync.WaitGroup
	results := make([]ServerStatus, 8)
	for i := range results {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			results[i] = m.Ensure("p1", root, "fake")
		}(i)
	}
	wg.Wait()
	defer m.ShutdownAll()

	if n := resolves.Load(); n != 1 {
		t.Fatalf("server resolved %d times, want 1", n)
	}
	for i, st := range results {
		if st.State != StateReady {
			t.Fatalf("caller %d got %s (%s)", i, st.State, st.Detail)
		}
	}
	statesMu.Lock()
	sawInstalling := false
	for _, s := range states {
		if s == StateInstalling {
			sawInstalling = true
		}
	}
	statesMu.Unlock()
	if !sawInstalling {
		t.Fatal("expected an installing status event")
	}
	if res := m.Request("p1", root, "fake", "textDocument/hover", map[string]interface{}{}); !res.OK {
		t.Fatalf("request failed: %s", res.Error)
	}
}

func TestShutdownProjectStopsServer(t *testing.T) {
	var resolves atomic.Int32
	withFakeRegistry(t, fakeAdapter{resolves: &resolves})
	m := NewManager(t.TempDir())
	root := t.TempDir()
	if st := m.Ensure("p1", root, "fake"); st.State != StateReady {
		t.Fatalf("ensure: %+v", st)
	}
	conn := m.conn("p1", registry[0])
	if conn == nil {
		t.Fatal("no connection")
	}
	m.ShutdownProject("p1")
	if conn.IsReady() {
		t.Fatal("connection still ready after shutdown")
	}
	if m.conn("p1", registry[0]) != nil {
		t.Fatal("entry kept after shutdown")
	}
	// A later open starts a fresh server.
	if st := m.Ensure("p1", root, "fake"); st.State != StateReady {
		t.Fatalf("restart: %+v", st)
	}
	m.ShutdownAll()
	if n := resolves.Load(); n != 2 {
		t.Fatalf("resolved %d times, want 2", n)
	}
}

func TestUnknownLanguageUnavailable(t *testing.T) {
	m := NewManager(t.TempDir())
	if st := m.Ensure("p1", t.TempDir(), "cobol"); st.State != StateUnavailable {
		t.Fatalf("got %+v", st)
	}
}
