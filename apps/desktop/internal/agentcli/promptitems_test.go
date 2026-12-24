package agentcli

import (
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestPromptItemsCache(t *testing.T) {
	var runs atomic.Int32
	release := make(chan struct{})
	c := NewPromptItemsCache(func(id, folder string) PromptItems {
		runs.Add(1)
		<-release
		return PromptItems{Commands: []ChatCommand{{Name: id + folder}}}
	})
	now := time.Now()
	c.now = func() time.Time { return now }

	var wg sync.WaitGroup
	for range 5 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if got := c.Get("claude", "/p"); len(got.Commands) != 1 || got.Commands[0].Name != "claude/p" {
				t.Errorf("got %+v", got)
			}
		}()
	}
	close(release)
	wg.Wait()
	if n := runs.Load(); n != 1 {
		t.Fatalf("listed %d times for one question, want 1", n)
	}

	now = now.Add(promptItemsTTL + time.Second)
	c.Get("claude", "/p")
	if n := runs.Load(); n != 2 {
		t.Fatalf("listed %d times after the answer went stale, want 2", n)
	}
	c.Bust("claude")
	c.Get("claude", "/p")
	if n := runs.Load(); n != 3 {
		t.Fatalf("listed %d times after a change, want 3", n)
	}
}

func TestListPromptItemsUnknownAgent(t *testing.T) {
	if got := ListPromptItems("nobody", ""); got.Commands == nil || got.Servers == nil || len(got.Commands)+len(got.Servers) != 0 {
		t.Fatalf("got %+v, want empty lists", got)
	}
}
