package main

import (
	"errors"
	"slices"
	"sync"
	"testing"

	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/sessionlaunch"
)

func TestChatChoicesSurviveARestart(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	if _, err := a.ChatSetModel("c1", "big"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSetEffort("c1", "high"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSetPermissionMode("c1", chat.ModePlan); err != nil {
		t.Fatal(err)
	}
	// As after a restart: the chat's state is gone, the session isn't.
	a.chat.Clear("c1")
	if _, err := a.ensureACP("c1"); err != nil {
		t.Fatal(err)
	}
	prov.mu.Lock()
	opts := prov.opts["c1"]
	prov.mu.Unlock()
	if opts.Model != "big" || opts.Effort != "high" || opts.PermissionMode != chat.ModePlan {
		t.Fatalf("started with %+v", opts)
	}
	if _, err := a.ChatSetPermissionMode("c1", chat.ModeFullAccess); err != nil {
		t.Fatal(err)
	}
	a.chat.Clear("c1")
	if mode := a.chat.PermissionMode("c1"); mode != chat.ModeFullAccess {
		t.Fatalf("full access should survive a restart, got %q", mode)
	}
}

func TestAnotherModelCarriesTheEffortOver(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	a.chatCatalog = chat.NewCatalog("")
	a.chatCatalog.RememberModels("fake", []chat.ModelInfo{
		{ID: "big", Efforts: []string{"high", "max"}},
		{ID: "mid", Efforts: []string{"low", "high"}},
		{ID: "small"},
	})
	if _, err := a.ensureACP("c1"); err != nil {
		t.Fatal(err)
	}
	pick := func(model, effort string) config.ChatChoices {
		t.Helper()
		if _, err := a.ChatSetEffort("c1", effort); err != nil {
			t.Fatal(err)
		}
		if _, err := a.ChatSetModel("c1", model); err != nil {
			t.Fatal(err)
		}
		return a.ChatDefaults()["fake"]
	}
	if got := pick("mid", "high"); got.Effort != "high" || got.Model != "mid" {
		t.Fatalf("both models have it: %+v", got)
	}
	if got := pick("mid", "max"); got.Effort != "high" || a.chat.Snapshot("c1").Effort != "high" {
		t.Fatalf("the nearest it has: %+v", got)
	}
	if got := prov.conn("c1").lastEffort(); got != "high" {
		t.Fatalf("the running agent is told: %q", got)
	}
	a.applyChatChoices("c1", "small", "", "")
	if got := a.chat.InForce("c1"); got.Effort != "" || got.Model != "small" || prov.conn("c1").lastEffort() != "" {
		t.Fatalf("one with no levels: %+v", got)
	}
	a.applyChatChoices("c1", "big", "", "")
	if got := a.chat.InForce("c1"); got.Effort != "high" {
		t.Fatalf("back to it on one that has some: %+v", got)
	}
}

func TestAgentReportsDontReplaceAChoice(t *testing.T) {
	a, _ := newChatTestApp(t, chatSession("c1"))
	a.chat.ReportMeta("c1", "", "default-model", "medium")
	if got := a.chat.Choices("c1"); got.Model != "" || got.Effort != "" {
		t.Fatalf("a report isn't a choice: %+v", got)
	}
	if st := a.chat.Snapshot("c1"); st.Model != "default-model" || st.Effort != "medium" {
		t.Fatalf("shown as in use: %+v", st)
	}
	a.chat.SetModel("c1", "big", nil)
	a.chat.ReportMeta("c1", "", "fallback", "")
	if st := a.chat.Snapshot("c1"); st.Model != "big" {
		t.Fatalf("the user's choice stays: %q", st.Model)
	}
}

func TestSetAutoCompactRestartsAnIdleAgent(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"), chatSession("c2"))
	if err := a.ChatSetAutoCompact("c1", 123); err == nil {
		t.Fatal("only the offered sizes")
	}
	if _, err := a.ensureACP("c1"); err != nil {
		t.Fatal(err)
	}
	old := prov.conn("c1")
	a.chat.SetWorking("c1", true)
	if err := a.ChatSetAutoCompact("c1", 300_000); err == nil {
		t.Fatal("a turn under way would be cut off")
	}
	a.chat.SetWorking("c1", false)
	if err := a.ChatSetAutoCompact("c1", 300_000); err != nil {
		t.Fatal(err)
	}
	prov.mu.Lock()
	window := prov.opts["c1"].AutoCompactWindow
	prov.mu.Unlock()
	if window != 300_000 || !old.closed || prov.starts.Load() != 2 {
		t.Fatalf("restarted with the size: %d closed=%v starts=%d", window, old.closed, prov.starts.Load())
	}
	if got := a.autoCompactWindow("c2", "fake"); got != 300_000 {
		t.Fatalf("the agent's next chats start there: %d", got)
	}
	if err := a.ChatSetAutoCompact("c1", 0); err != nil {
		t.Fatal(err)
	}
	if got := a.autoCompactWindow("c1", "fake"); got != 0 {
		t.Fatalf("back to the agent's own: %d", got)
	}
}

func TestAReplacedAgentGoesQuiet(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	if _, err := a.ensureACP("c1"); err != nil {
		t.Fatal(err)
	}
	a.acpMu.Lock()
	host := a.acpSessions["c1"].host
	a.acpMu.Unlock()
	a.closeACP("c1")
	if _, err := a.ensureACP("c1"); err != nil {
		t.Fatal(err)
	}
	// The old process exits only now.
	host.SetResumeID("old")
	host.Closed("signal: terminated")
	if _, ok := a.acpConn("c1"); !ok || prov.conn("c1").closed {
		t.Fatal("the old agent's exit closed the new one")
	}
	meta := config.SessionMeta{}
	if meta, _ = a.sessionMeta("c1"); meta.AgentSessionID != "" {
		t.Fatalf("the old agent moved the session: %+v", meta)
	}
	if items := a.chat.Snapshot("c1").Items; len(items) != 0 {
		t.Fatalf("nothing to report: %+v", items)
	}
}

func TestNextChatStartsWithWhatWasLastChosen(t *testing.T) {
	worker := chatSession("w1")
	worker.CreatedBy = "bot"
	a, _ := newChatTestApp(t, chatSession("c1"), worker)
	meta, _ := a.sessionMeta("c1")
	spec := sessionlaunch.Spec{AdapterID: meta.AdapterID, View: sessionlaunch.ViewChat}
	if got := a.startingChoices(spec); got != nil {
		t.Fatalf("nothing chosen yet: %+v", got)
	}
	for _, step := range []func() error{
		func() error { _, err := a.ChatSetModel("c1", "big"); return err },
		func() error { _, err := a.ChatSetPermissionMode("c1", chat.ModeAuto); return err },
		func() error { _, err := a.ChatSetPermissionMode("c1", chat.ModeFullAccess); return err },
	} {
		if err := step(); err != nil {
			t.Fatal(err)
		}
	}
	want := config.ChatChoices{Model: "big", PermissionMode: chat.ModeFullAccess}
	if got := a.startingChoices(spec); got == nil || *got != want {
		t.Fatalf("got %+v, want %+v (last permission mode should be remembered)", got, want)
	}
	// What was picked before a chat started is for that chat alone.
	a.applyChatChoices("c1", "small", "", "")
	if got := a.startingChoices(spec); got == nil || *got != want {
		t.Fatalf("one chat's choices became the default: %+v", got)
	}
	for name, other := range map[string]sessionlaunch.Spec{
		"a bot's worker": {AdapterID: meta.AdapterID, CreatedBy: "bot"},
		"a resumed chat": {AdapterID: meta.AdapterID, ResumeID: "r1"},
		"another agent":  {AdapterID: "other"},
	} {
		if got := a.startingChoices(other); got != nil {
			t.Errorf("%s starts with %+v", name, got)
		}
	}
	if _, err := a.ChatSetPermissionMode("c1", chat.ModeAsk); err != nil {
		t.Fatal(err)
	}
	if got := a.startingChoices(spec); got == nil || got.PermissionMode != chat.ModeAsk {
		t.Fatalf("asking again should be the start of the next chat: %+v", got)
	}
}

func TestRapidModelSwitchesCoalesceConnRPCs(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	if _, err := a.ensureACP("c1"); err != nil {
		t.Fatal(err)
	}
	conn := prov.conn("c1")
	startedFirst := make(chan struct{})
	releaseFirst := make(chan struct{})
	var once sync.Once
	conn.mu.Lock()
	conn.onSetModel = func(m string) {
		if m == "m1" {
			once.Do(func() { close(startedFirst) })
			<-releaseFirst
		}
	}
	conn.mu.Unlock()

	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		_, _ = a.ChatSetModel("c1", "m1")
	}()
	<-startedFirst

	// Queue two more switches while m1 is still in flight: m2 should be
	// skipped completely and m3 should land cleanly after m1 finishes.
	wg.Add(2)
	go func() {
		defer wg.Done()
		_, _ = a.ChatSetModel("c1", "m2")
	}()
	// Wait until m2 has updated chat state and bumped syncSeq.
	for a.chat.Model("c1") != "m2" {
	}
	go func() {
		defer wg.Done()
		_, _ = a.ChatSetModel("c1", "m3")
	}()
	for a.chat.Model("c1") != "m3" {
	}
	close(releaseFirst)
	wg.Wait()

	conn.mu.Lock()
	gotModels := append([]string(nil), conn.models...)
	conn.mu.Unlock()
	if !slices.Equal(gotModels, []string{"m1", "m3"}) {
		t.Fatalf("expected superseded m2 to be skipped, got SetModel calls %v", gotModels)
	}
	if got := a.chat.Model("c1"); got != "m3" {
		t.Fatalf("final model %q, want m3", got)
	}
}

func TestRefusedPermissionModeRollsBack(t *testing.T) {
	a, prov := newChatTestApp(t, chatSession("c1"))
	if _, err := a.ensureACP("c1"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ChatSetPermissionMode("c1", chat.ModeAcceptEdits); err != nil {
		t.Fatal(err)
	}
	conn := prov.conn("c1")
	conn.mu.Lock()
	conn.modeErr = errors.New("policy forbids auto")
	conn.mu.Unlock()

	if _, err := a.ChatSetPermissionMode("c1", chat.ModeAuto); err == nil {
		t.Fatal("expected error when agent refuses mode")
	}
	if got := a.chat.PermissionMode("c1"); got != chat.ModeAcceptEdits {
		t.Fatalf("expected rollback to accept-edits, got %q", got)
	}
}

func TestTheUsersNewChatsHaveFullAccessUntilTheyPickAnother(t *testing.T) {
	a, _ := newChatTestApp(t, chatSession("c1"))
	meta, _ := a.sessionMeta("c1")
	mine := sessionlaunch.Spec{AdapterID: meta.AdapterID, NewChat: true}
	mode := func() string {
		t.Helper()
		got := a.startingChoices(mine)
		if got == nil {
			t.Fatal("starts with nothing")
		}
		return got.PermissionMode
	}
	if config.DefaultChatMode != chat.ModeFullAccess || mode() != chat.ModeFullAccess {
		t.Fatalf("never picked: %q", mode())
	}
	if got := a.ChatDefaults()["claude"].PermissionMode; got != chat.ModeFullAccess {
		t.Errorf("the page is told %q", got)
	}
	// A model picked in a chat that asks first says nothing about the mode.
	if _, err := a.ChatSetModel("c1", "big"); err != nil {
		t.Fatal(err)
	}
	if got := mode(); got != chat.ModeFullAccess {
		t.Errorf("after a model pick: %q", got)
	}
	if _, err := a.ChatSetPermissionMode("c1", chat.ModeAsk); err != nil {
		t.Fatal(err)
	}
	if got := mode(); got != chat.ModeAsk {
		t.Errorf("asking was picked, and the next starts in %q", got)
	}
}

func TestWhatTheUserDidntStartDoesntGetFullAccessByItself(t *testing.T) {
	a, _ := newChatTestApp(t)
	for name, spec := range map[string]sessionlaunch.Spec{
		"a link, a hand-off or a lead": {AdapterID: "codex"},
		"a bot's":                      {AdapterID: "codex", CreatedBy: "bot", NewChat: true},
		"a conversation carried on":    {AdapterID: "codex", ResumeID: "r1", NewChat: true},
	} {
		if got := a.startingChoices(spec); got != nil {
			t.Errorf("%s starts with %+v", name, got)
		}
	}
	from := chatSession("s1")
	from.AdapterID = "codex"
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.Sessions = append(cfg.Sessions, from) })
	a.chat.SyncMeta("s1", chat.ModeAsk, "", "")
	if got := a.workMode(from, "claude"); chat.ModeRank(got) > chat.ModeRank(chat.ModeAsk) {
		t.Errorf("handed on in %q", got)
	}
	// From a terminal, where the mode isn't known.
	terminal := from
	terminal.ID, terminal.View = "t1", sessionlaunch.ViewCLI
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.Sessions = append(cfg.Sessions, terminal) })
	if got := a.workMode(terminal, "claude"); chat.ModeRank(got) > chat.ModeRank(chat.ModeAsk) {
		t.Errorf("handed on from a terminal in %q", got)
	}
}
