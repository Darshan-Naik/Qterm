package helperproc

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestClient_CallStub(t *testing.T) {
	stub := buildStub(t)
	c := &Client{Name: "Stub", Path: stub, Timeout: 5 * time.Second}
	defer c.Stop()

	out, err := c.Call("list_apps", nil)
	if err != nil {
		t.Fatal(err)
	}
	apps, ok := out["apps"].([]any)
	if !ok {
		t.Fatalf("got %#v", out)
	}
	if len(apps) != 0 {
		t.Fatalf("expected empty apps, got %#v", apps)
	}

	_, err = c.Call("click", map[string]any{"app": "Finder"})
	if err == nil {
		t.Fatal("expected unsupported")
	}
	he, ok := err.(*Error)
	if !ok || he.Code != "unsupported" {
		t.Fatalf("got %#v", err)
	}
}

func buildStub(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	out := filepath.Join(dir, "qterm-helper-stub")
	cmd := exec.Command("go", "build", "-o", out, "./cmd/qterm-helper-stub")
	cmd.Dir = filepath.Join("..", "..")
	cmd.Env = append(os.Environ(), "CGO_ENABLED=0")
	if outBytes, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("build stub: %v\n%s", err, outBytes)
	}
	return out
}

func TestClient_HelperThatDies(t *testing.T) {
	script := filepath.Join(t.TempDir(), "dies")
	if err := os.WriteFile(script, []byte("#!/bin/sh\nread line\nexit 1\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	exited := make(chan struct{}, 4)
	c := &Client{Name: "Helper", Path: script, Timeout: 5 * time.Second, OnExit: func() { exited <- struct{}{} }}
	defer c.Stop()
	_, err := c.Call("start", nil)
	if he, ok := err.(*Error); !ok || he.Code != "helper_exited" {
		t.Fatalf("got %v", err)
	}
	select {
	case <-exited:
	case <-time.After(2 * time.Second):
		t.Fatal("nobody was told")
	}
	// The next call starts it again.
	if _, err := c.Call("start", nil); err == nil {
		t.Fatal("expected it to die again")
	}
}

func TestClient_StopIsNotAnExit(t *testing.T) {
	exited := make(chan struct{}, 1)
	c := &Client{Path: buildStub(t), OnExit: func() { exited <- struct{}{} }}
	if _, err := c.Call("status", nil); err != nil {
		t.Fatal(err)
	}
	c.Stop()
	select {
	case <-exited:
		t.Fatal("a stop on purpose was reported as an exit")
	case <-time.After(200 * time.Millisecond):
	}
}
