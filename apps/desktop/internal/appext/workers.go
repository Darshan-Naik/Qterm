package appext

import (
	"bufio"
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"time"
)

//go:embed worker.mjs
var workerScript []byte

const (
	readyTimeout   = 20 * time.Second
	stopGrace      = 1500 * time.Millisecond
	CommandTimeout = 60 * time.Second
	ToolTimeout    = 180 * time.Second
)

// PendingReply waits for a worker reply.
type PendingReply struct {
	ch     chan replyResult
	cancel context.CancelFunc
}

type replyResult struct {
	ok     bool
	result any
	err    string
}

// Worker is a Node child process speaking NDJSON.
type Worker struct {
	cmd         *exec.Cmd
	stdin       *json.Encoder
	stdinCloser io.Closer
	ready       bool
	stopping    bool
	Commands    map[string]struct{}
	Tools       map[string]struct{}
	nextReq     int
	pending     map[int]*PendingReply
	mu          sync.Mutex
	done        chan struct{}
}

type hostCaller func(extensionID, method string, params any) (any, error)

// Workers manages background scripts for extensions.
type Workers struct {
	registry *Registry
	callHost hostCaller
	nodeBin  string
	script   string // path to extracted worker.mjs
	onPost   func(extensionID, name string, payload any)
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
	return &Workers{
		registry: registry,
		callHost: callHost,
		nodeBin:  node,
		script:   script,
	}, nil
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
	w.rejectAll(worker, "The extension was stopped.")
	_ = worker.write(map[string]any{"type": "stop"})
	worker.closeStdin()
	go func() {
		timer := time.NewTimer(stopGrace)
		defer timer.Stop()
		select {
		case <-worker.done:
			return
		case <-timer.C:
		}
		if worker.cmd != nil && worker.cmd.Process != nil {
			_ = worker.cmd.Process.Kill()
		}
	}()
}

// StopAll stops every worker.
func (w *Workers) StopAll() {
	for _, ext := range w.registry.All() {
		w.Stop(ext.ID)
	}
}

func (worker *Worker) write(msg map[string]any) error {
	worker.mu.Lock()
	defer worker.mu.Unlock()
	if worker.stdin == nil {
		return fmt.Errorf("worker stdin closed")
	}
	return worker.stdin.Encode(msg)
}

func (worker *Worker) closeStdin() {
	worker.mu.Lock()
	closer := worker.stdinCloser
	worker.stdin = nil
	worker.stdinCloser = nil
	worker.mu.Unlock()
	if closer != nil {
		_ = closer.Close()
	}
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
		cmd:         cmd,
		stdin:       json.NewEncoder(stdin),
		stdinCloser: stdin,
		Commands:    map[string]struct{}{},
		Tools:       map[string]struct{}{},
		nextReq:     1,
		pending:     map[int]*PendingReply{},
		done:        make(chan struct{}),
	}
	w.registry.SetWorker(id, worker)
	w.registry.SetBackground(id, "stopped")

	readyTimer := time.AfterFunc(readyTimeout, func() {
		worker.mu.Lock()
		ready := worker.ready
		worker.mu.Unlock()
		if ready {
			return
		}
		w.registry.AppendLog(id, "error", "The background script did not finish starting.")
		w.registry.SetBackground(id, "failed")
	})

	go func() {
		sc := bufio.NewScanner(stdout)
		sc.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
		for sc.Scan() {
			line := sc.Bytes()
			var msg map[string]any
			if err := json.Unmarshal(line, &msg); err != nil {
				continue
			}
			if w.registry.WorkerOf(id) != worker {
				continue
			}
			w.handleMessage(id, worker, msg, readyTimer)
		}
		readyTimer.Stop()
		worker.closeStdin()
		w.rejectAll(worker, "The extension's background script stopped.")
		if w.registry.ClearWorkerIf(id, worker) {
			worker.mu.Lock()
			stopping := worker.stopping
			worker.mu.Unlock()
			if !stopping {
				w.registry.SetBackground(id, "failed")
				w.registry.AppendLog(id, "error", "The background script exited.")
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
		w.registry.SetBackground(id, "running")
	case "failed":
		readyTimer.Stop()
		errText, _ := msg["error"].(string)
		w.registry.AppendLog(id, "error", errText)
		w.registry.SetBackground(id, "failed")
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

// Request asks the worker for a command/tool/request reply.
func (w *Workers) Request(id string, msg map[string]any, timeout time.Duration) (any, error) {
	worker := w.registry.WorkerOf(id)
	if worker == nil {
		return nil, fmt.Errorf("The extension is not running.")
	}
	worker.mu.Lock()
	if !worker.ready {
		worker.mu.Unlock()
		return nil, fmt.Errorf("The extension is still starting.")
	}
	reqID := worker.nextReq
	worker.nextReq++
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	pending := &PendingReply{ch: make(chan replyResult, 1), cancel: cancel}
	worker.pending[reqID] = pending
	worker.mu.Unlock()

	msg["reqId"] = reqID
	if err := worker.write(msg); err != nil {
		worker.mu.Lock()
		delete(worker.pending, reqID)
		worker.mu.Unlock()
		cancel()
		return nil, err
	}

	select {
	case <-ctx.Done():
		worker.mu.Lock()
		delete(worker.pending, reqID)
		worker.mu.Unlock()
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

// Emit sends an event to a running worker.
func (w *Workers) Emit(id, name string, payload any) {
	worker := w.registry.WorkerOf(id)
	if worker == nil {
		return
	}
	_ = worker.write(map[string]any{"type": "event", "name": name, "payload": payload})
}
