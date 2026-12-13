package main

import (
	"strings"
	"sync"
	"testing"
	"time"
)

func TestStartChatShellRunStreamsAndExits(t *testing.T) {
	var (
		mu      sync.Mutex
		chunks  []string
		exitEvt map[string]any
		done    = make(chan struct{})
		once    sync.Once
	)
	shellRunEmitMu.Lock()
	prev := shellRunEmit
	shellRunEmit = func(name string, payload map[string]any) {
		mu.Lock()
		defer mu.Unlock()
		switch name {
		case "chat:shell-output":
			if c, ok := payload["chunk"].(string); ok {
				chunks = append(chunks, c)
			}
		case "chat:shell-exit":
			exitEvt = payload
			once.Do(func() { close(done) })
		}
	}
	shellRunEmitMu.Unlock()
	t.Cleanup(func() {
		shellRunEmitMu.Lock()
		shellRunEmit = prev
		shellRunEmitMu.Unlock()
	})

	a := &App{}
	runID, err := a.StartChatShellRun("s1", t.TempDir(), "echo hello-stdout; echo hello-stderr >&2")
	if err != nil {
		t.Fatalf("StartChatShellRun: %v", err)
	}
	if runID == "" {
		t.Fatal("expected non-empty runID")
	}

	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("timed out waiting for chat:shell-exit")
	}

	mu.Lock()
	defer mu.Unlock()
	joined := strings.Join(chunks, "")
	if !strings.Contains(joined, "hello-stdout") || !strings.Contains(joined, "hello-stderr") {
		t.Fatalf("expected merged stdout+stderr, got %q", joined)
	}
	if exitEvt["runId"] != runID {
		t.Fatalf("exit runId=%v want %s", exitEvt["runId"], runID)
	}
	if exitEvt["exitCode"] != 0 {
		t.Fatalf("exitCode=%v want 0", exitEvt["exitCode"])
	}
	if exitEvt["stopped"] != false {
		t.Fatalf("stopped=%v want false", exitEvt["stopped"])
	}
}

func TestStopChatShellRunTerminatesCommand(t *testing.T) {
	var (
		mu      sync.Mutex
		exitEvt map[string]any
		done    = make(chan struct{})
		once    sync.Once
	)
	shellRunEmitMu.Lock()
	prev := shellRunEmit
	shellRunEmit = func(name string, payload map[string]any) {
		mu.Lock()
		defer mu.Unlock()
		if name == "chat:shell-exit" {
			exitEvt = payload
			once.Do(func() { close(done) })
		}
	}
	shellRunEmitMu.Unlock()
	t.Cleanup(func() {
		shellRunEmitMu.Lock()
		shellRunEmit = prev
		shellRunEmitMu.Unlock()
	})

	a := &App{}
	runID, err := a.StartChatShellRun("s2", t.TempDir(), "sleep 30")
	if err != nil {
		t.Fatalf("StartChatShellRun: %v", err)
	}

	time.Sleep(50 * time.Millisecond)
	if err := a.StopChatShellRun(runID); err != nil {
		t.Fatalf("StopChatShellRun: %v", err)
	}

	select {
	case <-done:
	case <-time.After(3 * time.Second):
		t.Fatal("timed out waiting for stopped chat:shell-exit")
	}

	mu.Lock()
	defer mu.Unlock()
	if exitEvt["runId"] != runID {
		t.Fatalf("exit runId=%v want %s", exitEvt["runId"], runID)
	}
	if exitEvt["stopped"] != true {
		t.Fatalf("expected stopped=true, got %+v", exitEvt)
	}
}
