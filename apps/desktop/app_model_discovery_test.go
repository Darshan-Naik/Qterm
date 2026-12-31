package main

import (
	"sync"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

func TestAnAgentSaysWhatItOffersBeforeAnyChat(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	a.chatCatalog = chat.NewCatalog("")
	prov.listed = []core.ChatModel{{ID: "neon", Label: "Neon"}}
	prov.delay = 20 * time.Millisecond

	// Whoever asks meanwhile waits for the same answer.
	var both sync.WaitGroup
	for range 2 {
		both.Go(func() {
			if got := a.ChatDiscoverModels("fake"); len(got) != 1 || got[0].ID != "neon" {
				t.Errorf("models: %+v", got)
			}
		})
	}
	both.Wait()
	a.ChatDiscoverModels("fake")
	if n := prov.starts.Load(); n != 1 {
		t.Fatalf("started %d times", n)
	}
	if opts := prov.opts[""]; !opts.Probe || !opts.ReadOnly || len(opts.MCPServers) > 0 {
		t.Fatalf("only a look: %+v", opts)
	}
	if !prov.conn("").isClosed() {
		t.Fatal("left running")
	}
}

func TestAnAgentThatSaysNothingIsLeftAlone(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	a.chatCatalog = chat.NewCatalog("")
	for range 2 {
		if got := a.ChatDiscoverModels("fake"); got == nil || len(got) != 0 {
			t.Fatalf("models: %+v", got)
		}
	}
	if n := prov.starts.Load(); n != 1 {
		t.Fatalf("started %d times", n)
	}
}
