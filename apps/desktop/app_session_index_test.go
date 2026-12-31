package main

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"qterm/internal/activity"
	"qterm/internal/agentcli"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/delegation"
	"qterm/internal/schedules"
)

// putTranscript writes a conversation the way the agent keeps it: user and
// assistant lines, taking turns.
func putTranscript(t *testing.T, id string, said ...string) string {
	t.Helper()
	home, _ := os.UserHomeDir()
	path := filepath.Join(home, ".claude", "projects", "-repo", id+".jsonl")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	var out []byte
	parent := ""
	for i, text := range said {
		uuid := id + "-" + string(rune('a'+i))
		line := map[string]any{"type": "user", "uuid": uuid, "parentUuid": parent, "message": map[string]any{"role": "user", "content": text}}
		if i%2 == 1 {
			line["type"] = "assistant"
			line["message"] = map[string]any{"role": "assistant", "content": []any{map[string]any{"type": "text", "text": text}}}
		}
		raw, _ := json.Marshal(line)
		out = append(append(out, raw...), '\n')
		parent = uuid
	}
	if err := os.WriteFile(path, out, 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func hitIDs(a *App, query string) string {
	out := ""
	for _, h := range a.SearchSessions(query) {
		out += h.SessionID + ":" + string(h.Source) + " "
	}
	return out
}

func TestSessionIndexFollowsConversations(t *testing.T) {
	a := testLifecycleApp(t)
	putTranscript(t, "c1", "fix the flaky login", "the retry was racing the redirect")
	putTranscript(t, "c2", schedules.FormatScheduledPrompt("Nightly", "check the redirect", "", false), "nothing new")
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{
			{ID: "live", Name: "One", Kind: "agent", AgentCLI: "claude", AgentSessionID: "c1"},
			{ID: "archived", Name: "Two", Kind: "agent", AgentCLI: "claude", AgentSessionID: "c2", Archived: true},
			{ID: "shell", Name: "redirect"},
			{ID: "run", Name: "redirect", Kind: "agent", Background: true},
		}
	})
	a.RefreshSessionSearch()
	if got := hitIDs(a, "flaky"); got != "live:prompt " {
		t.Fatalf("got %q", got)
	}
	// What was sent on a schedule isn't something the user asked.
	if got := hitIDs(a, "redirect"); got != "live:reply " {
		t.Fatalf("got %q", got)
	}
	if got := hitIDs(a, "two"); got != "archived:title " {
		t.Fatalf("got %q", got)
	}

	// The conversation went on, and then became another one.
	putTranscript(t, "c1", "fix the flaky login", "the retry was racing the redirect", "now the billing page")
	a.RefreshSessionSearch()
	if got := hitIDs(a, "billing"); got != "live:prompt " {
		t.Fatalf("got %q", got)
	}
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.Sessions[0].AgentSessionID = "" })
	a.RefreshSessionSearch()
	if got := hitIDs(a, "billing"); got != "" {
		t.Fatalf("got %q", got)
	}

	file := filepath.Join(a.store.DataDir(), talkFolder, "archived.json")
	if _, err := os.Stat(file); err != nil {
		t.Fatal(err)
	}
	if err := a.DeleteArchivedSession("archived"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(file); !os.IsNotExist(err) {
		t.Fatal("what was said outlived its session")
	}
}

func TestSidebarSearchFindsToolOutputToo(t *testing.T) {
	a := testLifecycleApp(t)
	path := putTranscript(t, "c1", `why does it say "not found"`, "a missing file")
	raw, _ := os.ReadFile(path)
	raw = append(raw, []byte(`{"type":"user","uuid":"t","parentUuid":"c1-b","message":{"content":[{"type":"tool_result","tool_use_id":"x","content":"ENOENT config.yaml"}]}}`+"\n")...)
	_ = os.WriteFile(path, raw, 0o644)
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", Kind: "agent", AgentCLI: "claude", AgentSessionID: "c1"}}
	})
	a.RefreshSessionSearch()
	for _, query := range []string{"enoent config", "missing file", `say "not found"`} {
		if got := a.SearchSessionConversations(query); len(got) != 1 {
			t.Errorf("%s: %v", query, got)
		}
	}
	if got := hitIDs(a, "enoent"); got != "" {
		t.Fatalf("tool output is not talk: %q", got)
	}
}

// recordless is an agent that keeps no file: it has to be started to be read.
type recordless struct {
	agentcli.ChatProvider
	items []chat.Item
	reads int
}

func (p *recordless) LoadChatHistory(string, string) ([]chat.Item, error) {
	p.reads++
	return p.items, nil
}

func TestTurnEndIsIndexed(t *testing.T) {
	a := testLifecycleApp(t)
	agent := &recordless{items: []chat.Item{{Kind: "user", Text: "first"}}}
	a.chatProviderFor = func(string) (agentcli.ChatProvider, bool) { return agent, true }
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.Sessions = []config.SessionMeta{{ID: "s", Kind: "agent", AdapterID: "fake", AgentSessionID: "c", LastActiveAt: 1}}
	})
	a.indexTalk(context.Background())
	a.indexTalk(context.Background())
	if agent.reads != 1 || hitIDs(a, "first") == "" {
		t.Fatalf("read %d times", agent.reads)
	}

	a.activity = activity.New(activity.Sources{TerminalUp: func(string) bool { return true }})
	t.Cleanup(a.activity.Close)
	a.startTalkIndex()
	t.Cleanup(a.stopTalkIndex)
	agent.items = append(agent.items, chat.Item{Kind: "assistant", Text: "second"})
	a.activity.Apply("s", activity.Event{Kind: activity.Prompt})
	a.activity.Apply("s", activity.Event{Kind: activity.TurnEnd})
	for deadline := time.Now().Add(5 * time.Second); hitIDs(a, "second") == ""; {
		if time.Now().After(deadline) {
			t.Fatal("the turn was never indexed")
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func TestTalkReadsTagsAsWords(t *testing.T) {
	talk := talkOf([]chat.Item{
		{Kind: "user", Text: "Carry on from @session:fix-login:3f2a and https://github.com/a/b/pull/7"},
		{Kind: "user", Text: delegation.FormatTask("Lead", "s1", "Look at it")},
		{Kind: "assistant", Text: "Done"},
	})
	if want := []string{"Carry on from @fix-login and #7"}; !slices.Equal(talk.Prompts, want) {
		t.Fatalf("got %q, want %q", talk.Prompts, want)
	}
}
