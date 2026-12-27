package lsp

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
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
	spawnEnv = func(string) []string { return os.Environ() }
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
			Params struct {
				TextDocument struct {
					URI string `json:"uri"`
				} `json:"textDocument"`
				Position json.RawMessage `json:"position"`
			} `json:"params"`
		}
		_ = json.Unmarshal(body, &msg)
		if msg.Method == "exit" || msg.Method == "crash" {
			return
		}
		mode := os.Getenv(fakeModeEnv)
		diag := map[string]interface{}{
			"severity": 1, "message": "boom",
			"range": map[string]interface{}{
				"start": map[string]int{"line": 2, "character": 4},
				"end":   map[string]int{"line": 2, "character": 8},
			},
		}
		if msg.ID == nil {
			if msg.Method == "textDocument/didOpen" {
				uri := msg.Params.TextDocument.URI
				switch mode {
				case "push":
					// Syntax first, then the full report a moment later.
					writeFake(map[string]interface{}{"jsonrpc": "2.0", "method": "textDocument/publishDiagnostics",
						"params": map[string]interface{}{"uri": uri, "diagnostics": []interface{}{}}})
					time.Sleep(100 * time.Millisecond)
					writeFake(map[string]interface{}{"jsonrpc": "2.0", "method": "textDocument/publishDiagnostics",
						"params": map[string]interface{}{"uri": uri, "diagnostics": []interface{}{diag}}})
				}
			}
			continue
		}
		var result interface{} = map[string]interface{}{}
		switch {
		case msg.Method == "initialize" && mode == "pull":
			result = map[string]interface{}{"capabilities": map[string]interface{}{"diagnosticProvider": map[string]interface{}{}}}
		case msg.Method == "textDocument/definition" && mode == "definition":
			result = []interface{}{map[string]interface{}{
				"targetUri":            msg.Params.TextDocument.URI,
				"targetSelectionRange": map[string]interface{}{"start": msg.Params.Position, "end": msg.Params.Position},
			}}
		case msg.Method == "textDocument/diagnostic":
			result = map[string]interface{}{"kind": "full", "resultId": "r1", "items": []interface{}{diag}}
		}
		writeFake(map[string]interface{}{"jsonrpc": "2.0", "id": *msg.ID, "result": result})
		if msg.Method == "textDocument/diagnostic" {
			// A pulled-from server's push after the pull must be ignored.
			writeFake(map[string]interface{}{"jsonrpc": "2.0", "method": "textDocument/publishDiagnostics",
				"params": map[string]interface{}{"uri": msg.Params.TextDocument.URI, "diagnostics": []interface{}{}}})
		}
	}
}

const fakeModeEnv = "QTERM_LSP_FAKE_MODE"

func writeFake(v interface{}) {
	out, _ := json.Marshal(v)
	fmt.Fprintf(os.Stdout, "Content-Length: %d\r\n\r\n%s", len(out), out)
}

type fakeAdapter struct {
	resolves *atomic.Int32
	delay    time.Duration
	mode     string
	langs    []string
	broken   bool
}

func (fakeAdapter) id() string { return "fake" }
func (f fakeAdapter) languages() []string {
	if f.langs != nil {
		return f.langs
	}
	return []string{"fake"}
}
func (fakeAdapter) detect(string) (bool, string) { return true, "" }
func (f fakeAdapter) resolve(ctx resolveContext) (LaunchSpec, error) {
	f.resolves.Add(1)
	ctx.onProgress("Installing fake…")
	time.Sleep(f.delay)
	if f.broken {
		return LaunchSpec{}, fmt.Errorf("no network")
	}
	exe, err := os.Executable()
	if err != nil {
		return LaunchSpec{}, err
	}
	return LaunchSpec{Command: exe, Env: []string{fakeServerEnv + "=1", fakeModeEnv + "=" + f.mode}}, nil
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
	conn, _ := m.entry("p1", "fake").live()
	if conn == nil {
		t.Fatal("no connection")
	}
	m.Shutdown(func(projectID string) bool { return projectID == "p1" })
	if conn.IsReady() {
		t.Fatal("connection still ready after shutdown")
	}
	if m.entry("p1", "fake") != nil {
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

func checkFixture(t *testing.T, mode string) (*Manager, string, string) {
	t.Helper()
	var resolves atomic.Int32
	withFakeRegistry(t, fakeAdapter{resolves: &resolves, mode: mode, langs: []string{"go"}})
	prevFirst, prevSettle := firstReportWait, settleWait
	firstReportWait, settleWait = 3*time.Second, 300*time.Millisecond
	t.Cleanup(func() { firstReportWait, settleWait = prevFirst, prevSettle })
	m := NewManager(t.TempDir())
	t.Cleanup(m.ShutdownAll)
	root := t.TempDir()
	file := filepath.Join(root, "main file.go")
	if err := os.WriteFile(file, []byte("package main\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	return m, root, file
}

func TestCheckFileWaitsForSettledPushReport(t *testing.T) {
	m, root, file := checkFixture(t, "push")
	res := m.CheckFile("p1", root, file)
	if !res.Checked {
		t.Fatalf("not checked: %s", res.Reason)
	}
	if len(res.Diagnostics) != 1 {
		t.Fatalf("got %d diagnostics, want the settled report's 1", len(res.Diagnostics))
	}
	// The check closes the file again, so nothing is left cached.
	if got := m.KnownProblems("p1", nil); len(got) != 0 {
		t.Fatalf("problems kept after check: %+v", got)
	}
}

func TestCheckFilePullsWhenServerAdvertisesIt(t *testing.T) {
	m, root, file := checkFixture(t, "pull")
	res := m.CheckFile("p1", root, file)
	if !res.Checked || len(res.Diagnostics) != 1 {
		t.Fatalf("got %+v", res)
	}
}

func TestCheckFileWithoutServer(t *testing.T) {
	m, root, _ := checkFixture(t, "push")
	res := m.CheckFile("p1", root, filepath.Join(root, "notes.txt"))
	if res.Checked || !strings.Contains(res.Reason, "txt") {
		t.Fatalf("got %+v", res)
	}
}

func TestPullDiagnosticsIgnorePushForOpenFiles(t *testing.T) {
	var resolves atomic.Int32
	withFakeRegistry(t, fakeAdapter{resolves: &resolves, mode: "pull"})
	m := NewManager(t.TempDir())
	defer m.ShutdownAll()
	var mu sync.Mutex
	var reports []int
	m.SetEmit(func(name string, data ...interface{}) {
		if name != "lsp:diagnostics" {
			return
		}
		mu.Lock()
		reports = append(reports, len(data[0].(DiagnosticsEvent).Diagnostics))
		mu.Unlock()
	})
	root := t.TempDir()
	m.Notify("p1", root, "fake", "textDocument/didOpen", map[string]interface{}{
		"textDocument": map[string]interface{}{"uri": "file:///x.fake", "languageId": "fake", "version": 1, "text": ""},
	})
	time.Sleep(400 * time.Millisecond)
	mu.Lock()
	defer mu.Unlock()
	// The pull's one problem, and not the empty push that followed it.
	if len(reports) != 1 || reports[0] != 1 {
		t.Fatalf("reports = %v", reports)
	}
}

func TestFailedStartIsNotRetriedAtOnce(t *testing.T) {
	var resolves atomic.Int32
	ad := fakeAdapter{resolves: &resolves, broken: true}
	withFakeRegistry(t, ad)
	prev := retryCooldown
	retryCooldown = 60 * time.Millisecond
	t.Cleanup(func() { retryCooldown = prev })
	m := NewManager(t.TempDir())
	defer m.ShutdownAll()
	root := t.TempDir()
	for range 3 {
		if st := m.Ensure("p1", root, "fake"); st.State != StateError || st.Detail == "" {
			t.Fatalf("got %+v", st)
		}
	}
	if n := resolves.Load(); n != 1 {
		t.Fatalf("tried %d times, want 1", n)
	}
	time.Sleep(2 * retryCooldown)
	m.Ensure("p1", root, "fake")
	if n := resolves.Load(); n != 2 {
		t.Fatalf("tried %d times after the cooldown, want 2", n)
	}
}

func TestCrashedServerFailsItsRequestsAndRestarts(t *testing.T) {
	var resolves atomic.Int32
	withFakeRegistry(t, fakeAdapter{resolves: &resolves})
	prev := retryCooldown
	retryCooldown = 0
	t.Cleanup(func() { retryCooldown = prev })
	m := NewManager(t.TempDir())
	defer m.ShutdownAll()
	root := t.TempDir()
	started := time.Now()
	if res := m.Request("p1", root, "fake", "crash", nil); res.OK {
		t.Fatalf("a crashed server answered: %+v", res)
	}
	if time.Since(started) > 5*time.Second {
		t.Fatal("the request waited for its timeout")
	}
	if res := m.Request("p1", root, "fake", "textDocument/hover", map[string]interface{}{}); !res.OK {
		t.Fatalf("not restarted: %+v", res)
	}
	if n := resolves.Load(); n != 2 {
		t.Fatalf("started %d times, want 2", n)
	}
}

func TestDefinitionLendsTheFile(t *testing.T) {
	m, root, file := checkFixture(t, "definition")
	got, err := m.Definition("p1", root, file, Position{Line: 3, Character: 7}, nil)
	if err != nil {
		t.Fatal(err)
	}
	// The fake server answers with the file it was lent and the place asked about.
	if len(got) != 1 || got[0].Path != file || got[0].Start != (Position{Line: 3, Character: 7}) {
		t.Fatalf("got %+v", got)
	}
	if _, docs := m.entry("p1", "go").live(); len(docs.open) != 0 {
		t.Fatalf("still on loan: %+v", docs.open)
	}
	if _, err := m.Definition("p1", root, filepath.Join(root, "gone.go"), Position{}, nil); err == nil {
		t.Fatal("a missing file was asked about")
	}
}

func TestSafeDirName(t *testing.T) {
	if got := safeDirName("0b7c-41_x"); got != "0b7c-41_x" {
		t.Fatalf("a project's folder was renamed: %q", got)
	}
	a, b := safeDirName("p:/w/feat-a/b"), safeDirName("p:/w/feat-a_b")
	if a == b {
		t.Fatalf("two worktrees share %q", a)
	}
	if long := safeDirName("p:/" + strings.Repeat("deep/", 100)); len(long) > 130 {
		t.Fatalf("%d characters", len(long))
	}
}
