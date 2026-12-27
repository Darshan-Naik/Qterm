package main

import (
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/osc133"
	"qterm/internal/scrollback"
	"qterm/internal/sessionhandoff"
	"qterm/internal/sessionlaunch"
)

// twoAgents is an app with a chat on "fake" that said something, and "fake2" to
// move it to.
func twoAgents(t *testing.T) (*App, *fakeProvider, *fakeProvider) {
	t.Helper()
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
	a.chatCatalog = chat.NewCatalog("")
	a.chatCatalog.RememberModels("fake", []chat.ModelInfo{{ID: "own", Efforts: []string{"low", "high", "max"}}})
	a.chatCatalog.RememberModels("fake2", []chat.ModelInfo{{ID: "big-model", Efforts: []string{"low", "high"}}, {ID: "plain"}})
	if err := a.submitPrompt("c1", "Rename the config loader to readConfig"); err != nil {
		t.Fatal(err)
	}
	a.chat.AppendAssistant("c1", "a1", "Renamed it in loader.go.")
	a.chat.SetWorking("c1", false)
	return a, prov, other
}

func TestAnotherAgentTakesOverWithTheNextMessage(t *testing.T) {
	a, prov, other := twoAgents(t)
	old := prov.conn("c1")
	snap, err := a.ChatSwitchAdapter("c1", "fake2", "big-model", "")
	if err != nil {
		t.Fatal(err)
	}
	if snap.SessionID != "c1" || snap.AdapterID != "fake2" {
		t.Fatalf("the composer is set up with the new one: %+v", snap)
	}
	// Until then it is the old one's, running and all.
	meta, _ := a.sessionMeta("c1")
	st := a.chat.Snapshot("c1")
	if meta.AdapterID != "fake" || meta.AgentSessionID != "rec-1" || other.conn("c1") != nil || st.NextAgent != "fake2" || st.Model != "big-model" {
		t.Fatalf("only picked: %+v %+v", meta, st)
	}
	if n := len(st.Items); st.Items[n-1].Handoff != nil {
		t.Fatal("nothing was handed over yet")
	}

	if _, err := a.ChatSend("c1", "Now add a test", nil); err != nil {
		t.Fatal(err)
	}
	got := other.conn("c1").messages()
	if len(got) != 1 || sessionhandoff.StripInline(got[0]) != "Now add a test" ||
		!strings.Contains(got[0], "Rename the config loader") || !strings.Contains(got[0], "Renamed it in loader.go.") {
		t.Fatalf("the message takes the conversation to the new agent: %v", got)
	}
	meta, _ = a.sessionMeta("c1")
	if len(meta.EarlierConversations) != 1 || meta.EarlierConversations[0].ResumeID != "rec-1" || meta.EarlierConversations[0].ToModel != "big-model" {
		t.Fatalf("the session keeps where the old agent's part is: %+v", meta.EarlierConversations)
	}
	if meta.AdapterID != "fake2" || meta.AgentCLI != "fake2" || meta.AgentSessionID != "" || meta.NextAgent != nil || meta.View != sessionlaunch.ViewChat {
		t.Fatalf("session moved to the new agent in place: %+v", meta)
	}
	old.mu.Lock()
	closed := old.closed
	old.mu.Unlock()
	other.mu.Lock()
	opts := other.opts["c1"]
	other.mu.Unlock()
	if !closed || opts.Model != "big-model" {
		t.Fatalf("old closed=%v, new on %q", closed, opts.Model)
	}
	items := a.chat.Snapshot("c1").Items
	if n := len(items); items[n-1].Text != "Now add a test" || items[n-2].Handoff == nil || a.chat.Snapshot("c1").NextAgent != "" {
		t.Fatalf("the divider goes above what was sent: %+v", items)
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

func TestPickingTheOldAgentAgainUndoesIt(t *testing.T) {
	a, prov, other := twoAgents(t)
	if _, err := a.ChatSetEffort("c1", "max"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSwitchAdapter("c1", "fake2", "big-model", ""); err != nil {
		t.Fatal(err)
	}
	if st := a.chat.Snapshot("c1"); st.Effort != "high" {
		t.Fatalf("the level comes along, as the nearest there is: %q", st.Effort)
	}
	if _, err := a.ChatSwitchAdapter("c1", "fake", "own", "high"); err != nil {
		t.Fatal(err)
	}
	st := a.chat.Snapshot("c1")
	if st.NextAgent != "" || st.Effort != "max" || prov.starts.Load() != 1 {
		t.Fatalf("as if no other had been picked: %+v", st)
	}
	if meta, _ := a.sessionMeta("c1"); meta.NextAgent != nil || meta.AgentSessionID != "rec-1" {
		t.Fatalf("its own conversation: %+v", meta)
	}
	if _, err := a.ChatSend("c1", "go on", nil); err != nil {
		t.Fatal(err)
	}
	if len(prov.conn("c1").messages()) != 2 || other.conn("c1") != nil {
		t.Fatal("the message goes to the agent it had")
	}
}

func TestThePickSurvivesARestart(t *testing.T) {
	a, _, _ := twoAgents(t)
	if _, err := a.ChatSwitchAdapter("c1", "fake2", "big-model", "low"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSetPermissionMode("c1", chat.ModeFullAccess); err != nil {
		t.Fatal(err)
	}
	if st := a.chat.Snapshot("c1"); st.PermissionMode != chat.ModeFullAccess || a.chat.PermissionMode("c1") != chat.ModeAsk {
		t.Fatalf("what is set meanwhile is the next one's: %+v", st)
	}
	a.chat.Clear("c1")
	st := a.chat.Snapshot("c1")
	if st.NextAgent != "fake2" || st.Model != "big-model" || st.Effort != "low" || st.PermissionMode != chat.ModeAsk {
		t.Fatalf("back as it was, but full access is turned on each time: %+v", st)
	}
}

func TestALimitWaitsWhileAnotherAgentIsPicked(t *testing.T) {
	a, _, _ := twoAgents(t)
	due := time.Now().Add(-time.Hour)
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.Sessions[0].LimitResume = &config.LimitResume{At: due.UnixMilli()} })
	if got := a.limitsDue(time.Now()); len(got) != 1 {
		t.Fatalf("due: %v", got)
	}
	if _, err := a.ChatSwitchAdapter("c1", "fake2", "big-model", ""); err != nil {
		t.Fatal(err)
	}
	if got := a.limitsDue(time.Now()); len(got) != 0 {
		t.Fatalf("up to the user's next message: %v", got)
	}
}

func TestTwoMessagesAtOnceHandOverOnce(t *testing.T) {
	a, prov, other := twoAgents(t)
	if _, err := a.ChatSwitchAdapter("c1", "fake2", "big-model", ""); err != nil {
		t.Fatal(err)
	}
	other.delay = 20 * time.Millisecond
	var both sync.WaitGroup
	for _, text := range []string{"one", "two"} {
		both.Go(func() { _, _ = a.ChatSend("c1", text, nil) })
	}
	both.Wait()
	a.chat.SetWorking("c1", false)
	waitFor(t, "both to reach the new agent", func() bool { return len(other.conn("c1").messages()) == 2 })
	if other.starts.Load() != 1 || len(prov.conn("c1").messages()) != 1 {
		t.Fatalf("starts=%d, old got %v", other.starts.Load(), prov.conn("c1").messages())
	}
	dividers := 0
	for _, it := range a.chat.Snapshot("c1").Items {
		if it.Handoff != nil {
			dividers++
		}
	}
	if dividers != 1 {
		t.Fatalf("%d dividers", dividers)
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
	if _, err := a.ChatSwitchAdapter("c1", "fake2", "big-model", ""); err == nil {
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
	if _, err := a.ChatSwitchAdapter("c1", "fake", "small", ""); err != nil {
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

	if _, err := a.ChatSwitchAdapter("c1", "fake", "small", ""); err != nil {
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
	if _, err := a.ChatSwitchAdapter("c1", "nochat", "", ""); err == nil {
		t.Fatal("an agent with no chat mode can't take the session")
	}
	if meta, _ := a.sessionMeta("c1"); meta.AdapterID != "fake" {
		t.Fatalf("unchanged: %+v", meta)
	}
}

func TestChatSwitchAdapterSilentOnOpeningPrompt(t *testing.T) {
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
	sb, err := scrollback.NewStore(filepath.Join(t.TempDir(), "scrollback"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(sb.Close)
	a.scrollback = sb
	a.shells = osc133.NewTracker(nil)
	// A new terminal: the prompt mark, then one prompt line. Nothing was run.
	a.shells.Feed("c1", []byte("\x1b]133;D;0\x07\x1b]133;A\x07"))
	sb.Append("c1", []byte("Last login: Sat Dec 27\r\n➜  q-term git:(main) "))

	if _, err := a.ChatSwitchAdapter("c1", "fake2", "fast-model", ""); err != nil {
		t.Fatal(err)
	}
	st := a.chat.Snapshot("c1")
	if len(st.Items) != 0 {
		t.Fatalf("the opening prompt is not a handoff: %+v", st.Items)
	}
	if a.ConversationBrief("c1") != "" {
		t.Fatal("nothing to tell the next agent")
	}
}

func TestChatSwitchAdapterHandsOverTerminalWork(t *testing.T) {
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
	sb, err := scrollback.NewStore(filepath.Join(t.TempDir(), "scrollback"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(sb.Close)
	a.scrollback = sb
	a.shells = osc133.NewTracker(nil)
	a.shells.Feed("c1", []byte("\x1b]133;C\x07"))
	sb.Append("c1", []byte("➜  q-term git:(main) ls\r\nloader.go\r\n➜  q-term git:(main) "))
	if !strings.Contains(a.ConversationBrief("c1"), "loader.go") {
		t.Fatal("the brief keeps the terminal")
	}

	if _, err := a.ChatSwitchAdapter("c1", "fake2", "fast-model", ""); err != nil {
		t.Fatal(err)
	}
	st := a.chat.Snapshot("c1")
	if len(st.Items) != 1 || st.Items[0].Handoff == nil {
		t.Fatalf("work in the terminal is handed over: %+v", st.Items)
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

	if _, err := a.ChatSwitchAdapter("c1", "fake2", "fast-model", ""); err != nil {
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

func TestTheUsersOwnHandoff(t *testing.T) {
	a, _, other := twoAgents(t)
	if err := a.ChatSetHandoffBrief("c1", "x"); err == nil {
		t.Fatal("there is nobody to hand over to")
	}
	if _, err := a.ChatSwitchAdapter("c1", "fake2", "big-model", ""); err != nil {
		t.Fatal(err)
	}
	if err := a.ChatSetHandoffBrief("c1", "Summary: finish auth refactor"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSetEffort("c1", "low"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSend("c1", "go on", nil); err != nil {
		t.Fatal(err)
	}
	if got := other.conn("c1").messages(); len(got) != 1 || !strings.Contains(got[0], "Summary: finish auth refactor") {
		t.Fatalf("goes with the message: %v", got)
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
	if _, err := a.ChatSwitchAdapter("c1", "fake2", "", ""); err == nil {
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
	for id, tc := range map[string]struct{ model, effort string }{"c1": {"big", "high"}, "c2": {"small", "low"}} {
		if _, err := a.ChatSwitchAdapter(id, "fake2", tc.model, ""); err != nil {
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
	a.chat.SetModel("c1", "small", nil)
	a.chat.SetEffort("c1", "high")
	host.SetMeta(core.ChatMeta{EffortInUse: "high"})
	got := a.chatCatalog.KnownModels("fake")
	if got[0].DefaultEffort != "medium" || got[1].DefaultEffort != "" {
		t.Fatalf("learnt %+v", got)
	}
}
