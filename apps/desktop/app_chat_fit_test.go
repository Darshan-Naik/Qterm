package main

import (
	"slices"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

func fitApp(t *testing.T) (*App, *fakeProvider) {
	t.Helper()
	a, prov := newChatTestApp(t, chatSession("c1"))
	a.chatCatalog = chat.NewCatalog("")
	a.chatCatalog.RememberModels("fake", []chat.ModelInfo{
		{ID: "big", Efforts: []string{"low", "high"}, Speeds: []chat.ModelSpeed{{ID: "fast", Label: "Fast"}}, Ultracode: true},
		{ID: "small", NoAuto: true},
	})
	return a, prov
}

func TestAModelWithoutAutoFallsToTheModeBelow(t *testing.T) {
	a, prov := fitApp(t)
	if _, err := a.ensureACP("c1"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSetPermissionMode("c1", chat.ModeAuto); err != nil {
		t.Fatal(err)
	}
	st, err := a.ChatSetModel("c1", "small")
	if err != nil || st.PermissionMode != chat.ModeAcceptEdits {
		t.Fatalf("on one without it: %q %v", st.PermissionMode, err)
	}
	if last := prov.conn("c1").lastMode(); last != chat.ModeAcceptEdits {
		t.Fatalf("the agent is told %q", last)
	}
	if meta, _ := a.sessionMeta("c1"); meta.Chat.PermissionMode != chat.ModeAuto {
		t.Fatalf("what was chosen is kept: %+v", meta.Chat)
	}
	if st, _ = a.ChatSetModel("c1", "big"); st.PermissionMode != chat.ModeAuto {
		t.Fatalf("back on one with it: %q", st.PermissionMode)
	}
}

func TestBoostsAreForOneChatAndItsAgent(t *testing.T) {
	a, prov := fitApp(t)
	both := chat.Boosts{Speed: "fast", Ultracode: true}
	if _, err := a.ChatSetBoosts("c1", both); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ensureACP("c1"); err != nil {
		t.Fatal(err)
	}
	prov.mu.Lock()
	started := prov.opts["c1"].Boosts
	prov.mu.Unlock()
	if started != both {
		t.Fatalf("started with %+v", started)
	}
	if _, err := a.ChatSetModel("c1", "small"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSetModel("c1", "big"); err != nil {
		t.Fatal(err)
	}
	if got := slices.Compact(prov.conn("c1").toldBoosts()); !slices.Equal(got, []chat.Boosts{{}, both}) {
		t.Fatalf("off where the model has none, and back: %+v", got)
	}
	a.chat.Clear("c1")
	if got := a.chat.Boosts("c1"); got != both {
		t.Fatalf("after a restart: %+v", got)
	}
	if _, ok := a.ChatDefaults()["fake"]; ok && a.initialChatChoices("another").Boosts != (chat.Boosts{}) {
		t.Fatal("never where the next chat starts")
	}
	if _, err := a.moveChatToAgent("c1", agentMove{adapterID: "fake2"}); err != nil {
		t.Fatal(err)
	}
	if meta, _ := a.sessionMeta("c1"); meta.Boosts != nil || a.chat.Boosts("c1") != (chat.Boosts{}) {
		t.Fatalf("never carried to another agent: %+v", meta.Boosts)
	}
}

func TestAListPutsRightWhatTheLastOneSaid(t *testing.T) {
	a, prov := fitApp(t)
	if _, err := a.ChatSetModel("c1", "big"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSetEffort("c1", "high"); err != nil {
		t.Fatal(err)
	}
	conn, err := a.ensureACP("c1")
	if err != nil {
		t.Fatal(err)
	}
	a.modelsListed("c1", "fake", conn, []core.ChatModel{{ID: "big", Efforts: []string{"low", "medium"}}})
	if got := prov.conn("c1").lastEffort(); got != "medium" || a.chat.InForce("c1").Effort != "medium" {
		t.Fatalf("effort %q", got)
	}
}

func TestWorkIsNotGivenToAnAgentThatCantBeHeldBack(t *testing.T) {
	a, prov := taskApp(t)
	loose := &fakeProvider{conns: map[string]*fakeConn{}, opts: map[string]core.ChatStartOptions{}, modes: []string{chat.ModeFullAccess}}
	a.chatProviderFor = func(id string) (core.ChatProvider, bool) {
		if id == "loose" {
			return loose, true
		}
		return prov, true
	}
	lead, _ := a.sessionMeta("lead")
	refused := func() error { return a.taskRefusal(lead, "loose") }
	if err := refused(); err == nil || !strings.Contains(err.Error(), "without asking") {
		t.Fatalf("a chat that asks first got round it: %v", err)
	}
	if err := a.exceedsMode("fake", chat.ModeAsk); err != nil {
		t.Fatal(err)
	}
	a.chat.SyncMeta("lead", chat.ModeFullAccess, "", "")
	if err := refused(); err != nil {
		t.Fatalf("nothing it does is more than full access: %v", err)
	}
}
