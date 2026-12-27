package main

import (
	"testing"
	"time"
)

func TestOnlyAnAgentBeingUpdatedIsWaitedFor(t *testing.T) {
	g := newPluginGate()
	through := make(chan string, 3)
	for _, id := range []string{"claude", "codex"} {
		go func() { g.wait(id, 5*time.Second); through <- id }()
	}
	select {
	case id := <-through:
		t.Fatalf("%s started before anyone knew", id)
	case <-time.After(30 * time.Millisecond):
	}
	g.hold([]string{"claude"})
	if id := <-through; id != "codex" {
		t.Fatalf("%s went first", id)
	}
	select {
	case <-through:
		t.Fatal("claude started on its old plugin")
	case <-time.After(30 * time.Millisecond):
	}
	g.release("claude")
	if id := <-through; id != "claude" {
		t.Fatal(id)
	}
	g.wait("claude", time.Second) // done: nothing left to wait for
	g.release("claude")

	stuck := newPluginGate()
	stuck.hold([]string{"claude"})
	began := time.Now()
	stuck.wait("claude", 20*time.Millisecond)
	if time.Since(began) > time.Second {
		t.Fatal("a stuck update held the session for good")
	}
	(*pluginGate)(nil).wait("claude", time.Second)
}
