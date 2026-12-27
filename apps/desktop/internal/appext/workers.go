package appext

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"qterm/internal/procs"
	"slices"
	"strings"
	"sync"
	"time"
)

//go:embed worker.mjs
var workerScript []byte

const (
	readyTimeout   = 20 * time.Second
	stopGrace      = 1500 * time.Millisecond
	quitGrace      = time.Second
	CommandTimeout = 60 * time.Second
	ToolTimeout    = 180 * time.Second
)

// PendingReply waits for a worker reply.
type PendingReply struct {
	ch chan replyResult
}

type replyResult struct {
	ok     bool
	result any
	err    string
}

// Worker is a Node child process speaking NDJSON.
type Worker struct {
	cmd      *exec.Cmd
	out      *outbox
	ready    bool
	stopping bool
	Commands map[string]struct{}
	Tools    map[string]struct{}
	nextReq  int
	pending  map[int]*PendingReply
	mu       sync.Mutex
	done     chan struct{}
	// settled closes once the script is up or has failed to start; whoever
	// asked something of it before then waits on this.
	settled    chan struct{}
	settleOnce sync.Once
	failure    string
}

// settle ends the wait for a script to start. failure "" = it is up.
func (worker *Worker) settle(failure string) {
	worker.settleOnce.Do(func() {
		worker.mu.Lock()
		worker.failure = failure
		worker.mu.Unlock()
		close(worker.settled)
	})
}

// Ready reports whether the script finished starting.
func (worker *Worker) Ready() bool {
	worker.mu.Lock()
	defer worker.mu.Unlock()
	return worker.ready
}

// Answers reports whether the script is up and registered this tool.
func (worker *Worker) Answers(tool string) bool {
	worker.mu.Lock()
	defer worker.mu.Unlock()
	_, ok := worker.Tools[tool]
	return worker.ready && ok
}

type hostCaller func(extensionID, method string, params any) (any, error)

// Workers manages background scripts for extensions.
type Workers struct {
	registry *Registry
	callHost hostCaller
	nodeBin  string
	script   string // path to extracted worker.mjs
	onPost   func(extensionID, name string, payload any)
	// onState hears that a script started, failed or stopped by itself.
	onState func()
	// asking reports whether the extension has a question up for the user:
	// its answer to us can't come before theirs to it.
	asking func(extensionID string) bool

	leavingMu sync.Mutex
	leaving   map[*Worker]struct{} // told to stop, and not gone yet
}

// setState records how a script is doing and tells whoever shows it.
func (w *Workers) setState(id, status string) {
	w.registry.SetBackground(id, status)
	if w.onState != nil {
		w.onState()
	}
}

// NewWorkers creates a worker manager. scriptDir receives the embedded worker.mjs.
func NewWorkers(registry *Registry, scriptDir string, callHost hostCaller) (*Workers, error) {
	if err := os.MkdirAll(scriptDir, 0o755); err != nil {
		return nil, err
	}
	script := filepath.Join(scriptDir, "worker.mjs")
	if err := os.WriteFile(script, workerScript, 0o644); err != nil {
		return nil, err
	}
	node := "node"
	if p, err := exec.LookPath("node"); err == nil {
		node = p
	} else if p, err := exec.LookPath("nodejs"); err == nil {
		node = p
	}
	w := &Workers{
		registry: registry,
		callHost: callHost,
		nodeBin:  node,
		script:   script,
	}
	go w.killLeftovers()
	return w, nil
}

func (w *Workers) rejectAll(worker *Worker, reason string) {
	worker.mu.Lock()
	defer worker.mu.Unlock()
	for id, p := range worker.pending {
		select {
		case p.ch <- replyResult{ok: false, err: reason}:
		default:
		}
		delete(worker.pending, id)
	}
}

// Stop stops one extension's worker.
func (w *Workers) Stop(id string) {
	worker := w.registry.TakeWorker(id)
	if worker == nil {
		return
	}
	worker.mu.Lock()
	worker.stopping = true
	worker.mu.Unlock()
	worker.settle("The extension was stopped.")
	w.rejectAll(worker, "The extension was stopped.")
	_ = worker.write(map[string]any{"type": "stop"})
	worker.out.close()
	w.leavingMu.Lock()
	if w.leaving == nil {
		w.leaving = map[*Worker]struct{}{}
	}
	w.leaving[worker] = struct{}{}
	w.leavingMu.Unlock()
	go func() {
		worker.end(stopGrace)
		w.leavingMu.Lock()
		delete(w.leaving, worker)
		w.leavingMu.Unlock()
	}()
}

// end waits for the script to go by itself, and sees to it when it doesn't.
func (worker *Worker) end(grace time.Duration) {
	timer := time.NewTimer(grace)
	defer timer.Stop()
	select {
	case <-worker.done:
		return
	case <-timer.C:
	}
	if worker.cmd != nil && worker.cmd.Process != nil {
		_ = worker.cmd.Process.Kill()
	}
}

// StopAll stops every worker, and returns once they are gone: the app may be
// quitting, and a script stuck in a loop would go on without it for good.
func (w *Workers) StopAll() {
	for _, ext := range w.registry.All() {
		w.Stop(ext.ID)
	}
	w.leavingMu.Lock()
	leaving := slices.Collect(maps.Keys(w.leaving))
	w.leavingMu.Unlock()
	var wg sync.WaitGroup
	for _, worker := range leaving {
		wg.Go(func() { worker.end(quitGrace) })
	}
	wg.Wait()
}

// killLeftovers ends scripts a crash of the app left running. One stuck in a
// loop never notices that the app is gone.
func (w *Workers) killLeftovers() {
	all, err := procs.List()
	if err != nil {
		return
	}
	for _, p := range all {
		if p.PPID == 1 && strings.HasSuffix(strings.TrimSpace(p.Args), " "+w.script) {
			if proc, err := os.FindProcess(p.PID); err == nil {
				_ = proc.Kill()
			}
		}
	}
}

func (worker *Worker) write(msg map[string]any) error {
	return worker.out.put(msg, false)
}

// Start launches the background script for an active extension.
func (w *Workers) Start(id string) {
	ext := w.registry.Active(id)
	if ext == nil {
		return
	}
	w.Stop(id)
	main := ext.Manifest.Main
	if main == "" {
		w.registry.SetBackground(id, "none")
		return
	}
	rec := w.registry.recordOf(id)
	if rec == nil || !rec.BackgroundGranted {
		w.registry.SetBackground(id, "needs-approval")
		return
	}

	cmd := exec.Command(w.nodeBin, w.script)
	cmd.Dir = ext.Dir
	stdin, err := cmd.StdinPipe()
	if err != nil {
		w.registry.AppendLog(id, "error", err.Error())
		w.registry.SetBackground(id, "failed")
		return
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		w.registry.AppendLog(id, "error", err.Error())
		w.registry.SetBackground(id, "failed")
		return
	}
	cmd.Stderr = nil
	if err := cmd.Start(); err != nil {
		_ = stdin.Close()
		w.registry.AppendLog(id, "error", err.Error())
		w.registry.SetBackground(id, "failed")
		return
	}

	worker := &Worker{
		cmd:      cmd,
		out:      newOutbox(),
		Commands: map[string]struct{}{},
		Tools:    map[string]struct{}{},
		nextReq:  1,
		pending:  map[int]*PendingReply{},
		done:     make(chan struct{}),
		settled:  make(chan struct{}),
	}
	go worker.out.drain(stdin)
	w.registry.SetWorker(id, worker)
	w.registry.SetBackground(id, "stopped")

	readyTimer := time.AfterFunc(readyTimeout, func() {
		if worker.Ready() || w.registry.WorkerOf(id) != worker {
			return
		}
		w.registry.AppendLog(id, "error", "The background script did not finish starting.")
		worker.settle("The extension's background script did not start.")
		w.setState(id, "failed")
	})

	go func() {
		readLines(stdout, maxWorkerLine, func(line []byte) {
			var msg map[string]any
			if err := json.Unmarshal(line, &msg); err != nil {
				return
			}
			// A script replaced by a reload may still be talking on its way out.
			if w.registry.WorkerOf(id) != worker {
				return
			}
			w.handleMessage(id, worker, msg, readyTimer)
		}, func() {
			w.registry.AppendLog(id, "error", "The background script sent a message over 64 MB, which was skipped.")
		})
		readyTimer.Stop()
		worker.out.close()
		worker.settle("The extension's background script stopped.")
		w.rejectAll(worker, "The extension's background script stopped.")
		if w.registry.ClearWorkerIf(id, worker) {
			worker.mu.Lock()
			stopping := worker.stopping
			worker.mu.Unlock()
			if !stopping {
				w.registry.AppendLog(id, "error", "The background script exited.")
				w.setState(id, "failed")
			}
		}
		_ = cmd.Wait()
		close(worker.done)
	}()

	_ = worker.write(map[string]any{
		"type":        "init",
		"extensionId": id,
		"version":     ext.Manifest.Version,
		"dir":         ext.Dir,
		"main":        filepath.Join(ext.Dir, main),
	})
}

func (w *Workers) handleMessage(id string, worker *Worker, msg map[string]any, readyTimer *time.Timer) {
	typ, _ := msg["type"].(string)
	switch typ {
	case "ready":
		readyTimer.Stop()
		worker.mu.Lock()
		worker.ready = true
		worker.Commands = toSet(msg["commands"])
		worker.Tools = toSet(msg["tools"])
		worker.mu.Unlock()
		worker.settle("")
		w.setState(id, "running")
	case "failed":
		readyTimer.Stop()
		errText, _ := msg["error"].(string)
		w.registry.AppendLog(id, "error", errText)
		first, _, _ := strings.Cut(errText, "\n")
		worker.settle(first)
		w.setState(id, "failed")
	case "log":
		level, _ := msg["level"].(string)
		text, _ := msg["text"].(string)
		if level != "error" {
			level = "info"
		}
		w.registry.AppendLog(id, level, text)
	case "post":
		// views.post: news for this extension's own pages.
		name, _ := msg["name"].(string)
		if name != "" && w.onPost != nil {
			w.onPost(id, name, msg["payload"])
		}
	case "call":
		callID, _ := asInt(msg["callId"])
		method, _ := msg["method"].(string)
		params := msg["params"]
		go func() {
			result, err := w.callHost(id, method, params)
			out := map[string]any{"type": "result", "callId": callID}
			if err != nil {
				out["ok"] = false
				out["error"] = err.Error()
			} else {
				out["ok"] = true
				out["result"] = result
			}
			_ = worker.write(out)
		}()
	case "reply":
		reqID, _ := asInt(msg["reqId"])
		worker.mu.Lock()
		pending := worker.pending[reqID]
		delete(worker.pending, reqID)
		worker.mu.Unlock()
		if pending == nil {
			return
		}
		// The reply channel holds one; cancelling here would race the
		// caller's select into a false timeout.
		ok, _ := msg["ok"].(bool)
		errText, _ := msg["error"].(string)
		pending.ch <- replyResult{ok: ok, result: msg["result"], err: errText}
	}
}

func toSet(v any) map[string]struct{} {
	out := map[string]struct{}{}
	arr, ok := v.([]any)
	if !ok {
		return out
	}
	for _, item := range arr {
		if s, ok := item.(string); ok {
			out[s] = struct{}{}
		}
	}
	return out
}

func asInt(v any) (int, bool) {
	switch n := v.(type) {
	case float64:
		return int(n), true
	case int:
		return n, true
	case json.Number:
		i, err := n.Int64()
		return int(i), err == nil
	default:
		return 0, false
	}
}

// Request asks the worker for a command/tool/request reply. One that is
// still starting is waited for.
func (w *Workers) Request(id string, msg map[string]any, timeout time.Duration) (any, error) {
	worker := w.registry.WorkerOf(id)
	if worker == nil {
		return nil, w.whyNotRunning(id)
	}
	<-worker.settled
	worker.mu.Lock()
	if !worker.ready {
		failure := worker.failure
		worker.mu.Unlock()
		if failure == "" {
			failure = "The extension's background script stopped."
		}
		return nil, errors.New(failure)
	}
	reqID := worker.nextReq
	worker.nextReq++
	pending := &PendingReply{ch: make(chan replyResult, 1)}
	worker.pending[reqID] = pending
	worker.mu.Unlock()
	forget := func() {
		worker.mu.Lock()
		delete(worker.pending, reqID)
		worker.mu.Unlock()
	}

	msg["reqId"] = reqID
	if err := worker.write(msg); err != nil {
		forget()
		return nil, err
	}

	timer := time.NewTimer(timeout)
	defer timer.Stop()
	for {
		select {
		case <-timer.C:
			if w.asking != nil && w.asking(id) {
				timer.Reset(timeout)
				continue
			}
			forget()
			return nil, fmt.Errorf("The extension did not answer in time.")
		case res := <-pending.ch:
			if !res.ok {
				if res.err == "" {
					res.err = "The extension failed."
				}
				return nil, fmt.Errorf("%s", res.err)
			}
			return res.result, nil
		}
	}
}

// whyNotRunning is why an extension's script can't be asked anything.
func (w *Workers) whyNotRunning(id string) error {
	if w.registry.BackgroundOf(id) == "needs-approval" {
		return fmt.Errorf("The extension's background script hasn't been allowed to run yet.")
	}
	return fmt.Errorf("This extension has no background script running.")
}

// Emit sends an event to a running worker.
func (w *Workers) Emit(id, name string, payload any) {
	worker := w.registry.WorkerOf(id)
	if worker == nil {
		return
	}
	_ = worker.out.put(map[string]any{"type": "event", "name": name, "payload": payload}, true)
}
