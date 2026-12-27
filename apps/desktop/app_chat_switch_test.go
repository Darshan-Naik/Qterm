package main

import (
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/sessionhandoff"
	"qterm/internal/sessionlaunch"
)

func TestChatSwitchAdapterContinuesInTheSameSession(t *testing.T) {
	started := chatSession("c1")
	started.AgentSessionID = "rec-1"
	a, prov := newChatTestApp(t, started)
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
	if len(meta.EarlierConversations) != 1 || meta.EarlierConversations[0].ResumeID != "rec-1" || meta.EarlierConversations[0].ToModel != "big-model" {
		t.Fatalf("the session keeps where the old agent's part is: %+v", meta.EarlierConversations)
	}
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
	if opts.Model != "big-model" {
		t.Fatalf("the new agent starts on the model: %q", opts.Model)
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
	got := other.conn("c1").messages()
	if len(got) != 1 || sessionhandoff.StripInline(got[0]) != "Now add a test" ||
		!strings.Contains(got[0], "Rename the config loader") || !strings.Contains(got[0], "Renamed it in loader.go.") {
		t.Fatalf("the next message takes the conversation to the new agent: %v", got)
	}
	items := a.chat.Snapshot("c1").Items
	if last := items[len(items)-1]; last.Text != "Now add a test" {
		t.Fatalf("the user sees what they wrote: %q", last.Text)
	}
	a.chat.SetWorking("c1", false)
	if _, err := a.ChatSend("c1", "and docs", nil); err != nil {
		t.Fatal(err)
	}
	if got := other.conn("c1").messages(); len(got) != 2 || got[1] != "and docs" {
		t.Fatalf("the hand-off goes once: %v", got)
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
	if _, err := a.ChatSend("c1", "go on", nil); err != nil {
		t.Fatal(err)
	}
	if got := other.conn("c1").messages(); len(got) != 1 || !strings.Contains(got[0], "Summary: finish auth refactor") {
		t.Fatalf("the user's own brief goes with the message: %v", got)
	}
	st := a.chat.Snapshot("c1")
	if len(st.Items) != 2 || st.Items[0].Handoff == nil || st.Items[0].Handoff.AgentID != "fake2" {
		t.Fatalf("expected handoff notice when brief is present: %+v", st.Items)
	}
}

func TestChatSwitchAdapterWaitsForTheTurn(t *testing.T) {
	a, _ := newChatTestApp(t, chatSession("c1"))
	other := &fakeProvider{conns: map[string]*fakeConn{}, opts: map[string]core.ChatStartOptions{}}
	first := a.chatProviderFor
	a.chatProviderFor = func(id string) (core.ChatProvider, bool) {
		if id == "fake2" {
			return other, true
		}
		return first(id)
	}
	if err := a.submitPrompt("c1", "work"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSwitchAdapter("c1", "fake2", ""); err == nil {
		t.Fatal("a turn under way would be cut off")
	}
	if err := a.submitPrompt("c1", "and then this"); err != nil {
		t.Fatal(err)
	}
	if st := a.chat.Snapshot("c1"); len(st.Queued) != 1 {
		t.Fatalf("a prompt sent for the user waits for the turn: %+v", st.Queued)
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

func TestSwitchingAgentPicksUpItsSavedEffort(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"), chatSession("c2"))
	other := &fakeProvider{conns: map[string]*fakeConn{}, opts: map[string]core.ChatStartOptions{}}
	a.chatProviderFor = func(id string) (core.ChatProvider, bool) {
		if id == "fake2" {
			return other, true
		}
		return prov, true
	}
	a.chatCatalog = chat.NewCatalog("")
	a.chatCatalog.RememberModels("fake2", []chat.ModelInfo{{ID: "big", Efforts: []string{"low", "high"}}, {ID: "small", Efforts: []string{"low"}}})
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.ChatDefaults = map[string]config.ChatChoices{"fake2": {Effort: "high"}}
	})
	for id, tc := range map[string]struct{ model, effort string }{"c1": {"big", "high"}, "c2": {"small", ""}} {
		if _, err := a.ChatSwitchAdapter(id, "fake2", tc.model); err != nil {
			t.Fatal(err)
		}
		if got := a.chat.Choices(id).Effort; got != tc.effort {
			t.Errorf("on %s: effort %q, want %q", tc.model, got, tc.effort)
		}
		if meta, _ := a.sessionMeta(id); meta.Chat == nil || meta.Chat.Effort != tc.effort {
			t.Errorf("on %s: kept %+v", tc.model, meta.Chat)
		}
	}
}

func TestAnEffortNobodyChoseIsLearntForItsModel(t *testing.T) {
	a, _ := newChatTestApp(t, chatSession("c1"))
	a.chatCatalog = chat.NewCatalog("")
	a.chatCatalog.RememberModels("fake", []chat.ModelInfo{{ID: "big"}, {ID: "small"}})
	host := &chatHostBridge{app: a, sessionID: "c1"}
	host.SetMeta(core.ChatMeta{Model: "big", EffortInUse: "medium"})
	a.chat.SetModel("c1", "small")
	a.chat.SetEffort("c1", "high")
	host.SetMeta(core.ChatMeta{EffortInUse: "high"})
	got := a.chatCatalog.KnownModels("fake")
	if got[0].DefaultEffort != "medium" || got[1].DefaultEffort != "" {
		t.Fatalf("learnt %+v", got)
	}
}
