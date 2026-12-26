package config

import (
	"path/filepath"
	"sync"
	"testing"
)

func TestStoreGetDeepClonesMapsUnderConcurrency(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	s := NewTestStore(path)
	defer s.Close()

	v0 := s.Version()
	s.Update(func(c *AppConfig) {
		c.AgentCLIs["claude"] = "/usr/local/bin/claude"
		c.CollapsedProjects["p1"] = true
		c.DisabledProviders["grok"] = true
	})
	if s.Version() <= v0 {
		t.Fatalf("expected Version to increment on Update: v0=%d now=%d", v0, s.Version())
	}

	var wg sync.WaitGroup
	for range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 100 {
				snap := s.Get()
				snap.AgentCLIs["mutated"] = "should-not-leak"
				snap.CollapsedProjects["mutated"] = true
				snap.DisabledProviders["mutated"] = true
			}
		}()
	}
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 100 {
				s.Update(func(c *AppConfig) {
					c.AgentCLIs["codex"] = "/usr/local/bin/codex"
				})
			}
		}()
	}
	wg.Wait()

	final := s.Get()
	if _, leaked := final.AgentCLIs["mutated"]; leaked {
		t.Fatal("mutation on Get() snapshot leaked into Store")
	}
	if final.AgentCLIs["claude"] != "/usr/local/bin/claude" || final.AgentCLIs["codex"] != "/usr/local/bin/codex" {
		t.Fatalf("unexpected AgentCLIs: %+v", final.AgentCLIs)
	}
}
