package main

import (
	"testing"
	"time"

	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/sessionhandoff"
)

func testLifecycleApp(t *testing.T) *App {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	store, err := config.NewStore()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	a := &App{store: store}
	a.chat = chat.NewManager(nil, func(string, string, chat.Delivery) error { return nil })
	a.handoffs = control.NewHandoffStore(t.TempDir())
	return a
}

func TestArchiveListAndDelete(t *testing.T) {
	a := testLifecycleApp(t)
	id := "sess-1"
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{
			ID: id, Name: "Alpha", ProjectID: "p1", Cwd: t.TempDir(), CreatedAt: time.Now(),
			Kind: "agent", View: "chat", AdapterID: "claude", AgentCLI: "claude",
		}}
	})

	if err := a.ArchiveSession(id); err != nil {
		t.Fatal(err)
	}
	meta, ok := a.sessionMeta(id)
	if !ok || !meta.Archived {
		t.Fatal("expected archived meta")
	}
	listed := a.ListArchivedSessions()
	if len(listed) != 1 || listed[0].ID != id || listed[0].Name != "Alpha" {
		t.Fatalf("archived list: %+v", listed)
	}
	if err := a.DeleteArchivedSession(id); err != nil {
		t.Fatal(err)
	}
	if _, ok := a.sessionMeta(id); ok {
		t.Fatal("expected deleted")
	}
	if len(a.ListArchivedSessions()) != 0 {
		t.Fatal("expected empty archive")
	}
}

func TestDeliverHandoffRequiresBrief(t *testing.T) {
	a := testLifecycleApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "a", Name: "A", Cwd: "/tmp"},
			{ID: "b", Name: "B", Cwd: "/tmp"},
		}
	})
	if _, err := a.DeliverHandoff("a", "b"); err == nil {
		t.Fatal("expected empty brief error")
	}
}

func TestDeliverHandoffCreatesBlob(t *testing.T) {
	a := testLifecycleApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "a", Name: "A", Cwd: "/tmp", AdapterID: "agent"},
			{ID: "b", Name: "B", Cwd: "/tmp", AdapterID: "agent"},
		}
	})
	_ = a.chat.Send("a", "fix the flaky test")
	a.chat.AppendAssistant("a", "as1", "Looking into the flaky test.")

	hid, err := a.DeliverHandoff("a", "b")
	if err != nil {
		t.Fatal(err)
	}
	if hid == "" {
		t.Fatal("expected handoff id")
	}
	body, err := a.handoffs.Read("b", hid)
	if err != nil {
		t.Fatal(err)
	}
	if body == "" || !containsStr(body, "## User") {
		t.Fatalf("bad handoff body: %s", body)
	}
}

func TestReadToolPrompt(t *testing.T) {
	out := sessionhandoff.ReadToolPrompt("abc123", sessionhandoff.PromptNew)
	if out == "" || !containsStr(out, "read_handoff") || !containsStr(out, "abc123") {
		t.Fatalf("bad prompt: %s", out)
	}
	fileOut := sessionhandoff.ReadFilePrompt("/tmp/h.md", sessionhandoff.PromptNew)
	if fileOut == "" || !containsStr(fileOut, "/tmp/h.md") || containsStr(fileOut, "read_handoff") {
		t.Fatalf("bad file prompt: %s", fileOut)
	}
}

func TestDeliverHandoffRefusesReleasedAndManagedTargets(t *testing.T) {
	a := testLifecycleApp(t)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "src", Name: "Src", Cwd: "/tmp", AdapterID: "agent"},
			{ID: "released", Name: "Released", Cwd: "/tmp", AdapterID: "agent"},
			{ID: "bot-own", Name: "Ada", Cwd: "/tmp", AdapterID: "agent", BotID: "b1"},
			{ID: "bot-run", Name: "Worker", Cwd: "/tmp", AdapterID: "agent", BotRun: &config.BotRun{BotID: "b1", ReadOnly: true}},
		}
		cfg.Bots = []config.BotMeta{{ID: "b1", Name: "Ada", SessionID: "bot-own"}}
		cfg.Orchestrators = []config.OrchestratorMeta{{ID: "t1", Title: "Team", Status: "active"}}
		cfg.OrchestratorMembers = []config.OrchestratorMemberMeta{
			{OrchestratorID: "t1", SessionID: "released", Role: "reviewer", State: "dismissed"},
		}
	})
	_ = a.chat.Send("src", "summarize changes")
	a.chat.AppendAssistant("src", "as1", "Here is the summary.")

	for _, target := range []string{"released", "bot-own", "bot-run"} {
		if _, err := a.DeliverHandoff("src", target); err == nil {
			t.Fatalf("expected DeliverHandoff refusal for target %q", target)
		}
	}
}

func TestDeliverHandoffUsesFilePromptWithoutControlTools(t *testing.T) {
	a := testLifecycleApp(t)
	delivered := make(chan string, 1)
	a.chat = chat.NewManager(nil, func(sid string, prompt string, _ chat.Delivery) error {
		if sid == "tgt" {
			delivered <- prompt
		}
		return nil
	})
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "src", Name: "Src", Cwd: "/tmp", View: "chat", AdapterID: "agent"},
			{ID: "tgt", Name: "Tgt", Cwd: "/tmp", View: "chat", AdapterID: "agent"},
		}
	})
	_ = a.chat.Send("src", "fix tests")
	a.chat.AppendAssistant("src", "as1", "Done.")

	hid, err := a.DeliverHandoff("src", "tgt")
	if err != nil {
		t.Fatal(err)
	}
	select {
	case prompt := <-delivered:
		if containsStr(prompt, "read_handoff") || !containsStr(prompt, a.handoffs.Path("tgt", hid)) {
			t.Fatalf("expected file-based hand-off prompt without control tools, got: %s", prompt)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for hand-off prompt")
	}
}

func containsStr(s, sub string) bool {
	return len(s) >= len(sub) && (s == sub || indexOfStr(s, sub) >= 0)
}

func indexOfStr(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
