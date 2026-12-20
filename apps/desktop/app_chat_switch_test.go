package main

import (
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/sessionlaunch"
)

func TestChatSwitchAdapterContinuesInTheSameSession(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	other := &fakeProvider{conns: map[string]*fakeConn{}, opts: map[string]core.ChatStartOptions{}}
	a.chatProviderFor = func(id string) (core.ChatProvider, bool) {
		switch id {
		case "fake":
			return prov, true
		case "fake2":
			return other, true
		}
		return nil, false
	}

	if err := a.submitPrompt("c1", "Rename the config loader to readConfig"); err != nil {
		t.Fatal(err)
	}
	a.chat.AppendAssistant("c1", "a1", "Renamed it in loader.go.")
	a.chat.SetWorking("c1", false)
	old := prov.conn("c1")

	snap, err := a.ChatSwitchAdapter("c1", "fake2", "big-model")
	if err != nil {
		t.Fatal(err)
	}
	if snap.SessionID != "c1" || snap.AdapterID != "fake2" {
		t.Fatalf("snapshot for the same session on the new agent: %+v", snap)
	}
	meta, _ := a.sessionMeta("c1")
	if meta.AdapterID != "fake2" || meta.AgentCLI != "fake2" || meta.AgentSessionID != "" || meta.View != sessionlaunch.ViewChat {
		t.Fatalf("session moved to the new agent in place: %+v", meta)
	}
	old.mu.Lock()
	closed := old.closed
	old.mu.Unlock()
	if !closed {
		t.Fatal("the old agent's chat is closed")
	}

	waitFor(t, "the new agent to start", func() bool { return other.conn("c1") != nil })
	other.mu.Lock()
	opts := other.opts["c1"]
	other.mu.Unlock()
	if opts.Model != "big-model" || !strings.Contains(opts.Instructions, "Rename the config loader") ||
		!strings.Contains(opts.Instructions, "Renamed it in loader.go.") {
		t.Fatalf("the new agent starts on the model with a hand-off: model=%q instructions=%q", opts.Model, opts.Instructions)
	}

	st := a.chat.Snapshot("c1")
	if len(st.Items) < 3 || st.Items[0].Kind != "user" || st.Items[len(st.Items)-1].Kind != "notice" {
		t.Fatalf("the earlier timeline stays, with a notice: %+v", st.Items)
	}
	if st.Working || st.Model != "big-model" {
		t.Fatalf("state after the switch: %+v", st)
	}

	if _, err := a.ChatSend("c1", "Now add a test", nil); err != nil {
		t.Fatal(err)
	}
	if got := other.conn("c1").messages(); len(got) != 1 || got[0] != "Now add a test" {
		t.Fatalf("the next message goes to the new agent: %v", got)
	}
	if got := old.messages(); len(got) != 1 {
		t.Fatalf("nothing more reaches the old agent: %v", got)
	}
}

func TestChatSwitchAdapterRefusedMidTurn(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	other := &fakeProvider{conns: map[string]*fakeConn{}, opts: map[string]core.ChatStartOptions{}}
	a.chatProviderFor = func(id string) (core.ChatProvider, bool) {
		switch id {
		case "fake":
			return prov, true
		case "fake2":
			return other, true
		}
		return nil, false
	}

	if err := a.submitPrompt("c1", "Rename the config loader"); err != nil {
		t.Fatal(err)
	}
	if !a.chat.Snapshot("c1").Working {
		t.Fatal("the turn is under way")
	}
	if _, err := a.ChatSwitchAdapter("c1", "fake2", "big-model"); err == nil {
		t.Fatal("another agent can't take the session mid-turn")
	}
	if meta, _ := a.sessionMeta("c1"); meta.AdapterID != "fake" {
		t.Fatalf("still the same agent: %+v", meta)
	}
	if c := prov.conn("c1"); c == nil || c.closed {
		t.Fatal("the running agent's chat stays open")
	}
	if other.conn("c1") != nil {
		t.Fatal("the other agent never starts")
	}

	// The same agent still changes model mid-turn.
	if _, err := a.ChatSwitchAdapter("c1", "fake", "small"); err != nil {
		t.Fatal(err)
	}
	if a.chat.Snapshot("c1").Model != "small" {
		t.Fatal("the model changed")
	}
}

func TestChatSwitchAdapterSameAgentOnlyChangesModel(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	a.warmChat("c1")
	waitFor(t, "the agent to start", func() bool { return prov.conn("c1") != nil })

	if _, err := a.ChatSwitchAdapter("c1", "fake", "small"); err != nil {
		t.Fatal(err)
	}
	if prov.starts.Load() != 1 {
		t.Fatalf("same agent: no new chat (%d starts)", prov.starts.Load())
	}
	if prov.conn("c1").closed {
		t.Fatal("same agent: the chat stays open")
	}
	if a.chat.Snapshot("c1").Model != "small" {
		t.Fatal("the model changed")
	}
	if meta, _ := a.sessionMeta("c1"); meta.AdapterID != "fake" {
		t.Fatalf("still the same agent: %+v", meta)
	}
}

func TestChatSwitchAdapterRefusesAnAgentWithoutChat(t *testing.T) {
	a, _ := newChatTestApp(t, chatSession("c1"))
	if _, err := a.ChatSwitchAdapter("c1", "nochat", ""); err == nil {
		t.Fatal("an agent with no chat mode can't take the session")
	}
	if meta, _ := a.sessionMeta("c1"); meta.AdapterID != "fake" {
		t.Fatalf("unchanged: %+v", meta)
	}
}

func TestChatSwitchAdapterSilentOnEmptySession(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	other := &fakeProvider{conns: map[string]*fakeConn{}, opts: map[string]core.ChatStartOptions{}}
	a.chatProviderFor = func(id string) (core.ChatProvider, bool) {
		switch id {
		case "fake":
			return prov, true
		case "fake2":
			return other, true
		}
		return nil, false
	}

	if _, err := a.ChatSwitchAdapter("c1", "fake2", "fast-model"); err != nil {
		t.Fatal(err)
	}
	st := a.chat.Snapshot("c1")
	if len(st.Items) != 0 {
		t.Fatalf("empty session switch should not inject a handoff notice: %+v", st.Items)
	}
	if st.Model != "fast-model" {
		t.Fatalf("expected model fast-model, got %q", st.Model)
	}
}

func TestChatSwitchAdapterWithCustomBrief(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	other := &fakeProvider{conns: map[string]*fakeConn{}, opts: map[string]core.ChatStartOptions{}}
	a.chatProviderFor = func(id string) (core.ChatProvider, bool) {
		switch id {
		case "fake":
			return prov, true
		case "fake2":
			return other, true
		}
		return nil, false
	}

	if _, err := a.ChatSwitchAdapterWithBrief("c1", "fake2", "pro", "Summary: finish auth refactor"); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "new agent starts", func() bool { return other.conn("c1") != nil })
	other.mu.Lock()
	opts := other.opts["c1"]
	other.mu.Unlock()
	if !strings.Contains(opts.Instructions, "Summary: finish auth refactor") {
		t.Fatalf("expected custom brief in instructions, got %q", opts.Instructions)
	}
	st := a.chat.Snapshot("c1")
	if len(st.Items) == 0 || st.Items[len(st.Items)-1].Kind != "notice" {
		t.Fatalf("expected handoff notice when brief is present: %+v", st.Items)
	}
}

func TestChatSendDropsAttachmentsAPTYCantTake(t *testing.T) {
	a, _ := newChatTestApp(t)
	kept, res := a.acceptedAttachments("nope", []chat.Image{
		{MediaType: "image/png", Data: "eA=="},
		{MediaType: chat.MediaTypePDF, Data: "eA=="},
	})
	if len(kept) != 0 || res.DroppedImages != 1 || res.DroppedPDFs != 1 {
		t.Fatalf("no chat connection takes no attachments: kept=%v res=%+v", kept, res)
	}
}
