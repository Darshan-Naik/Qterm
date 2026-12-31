package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/sessionhandoff"
)

// recordProvider answers with the record asked for.
type recordProvider struct {
	fakeProvider
	records map[string][]chat.Item
}

func (p *recordProvider) LoadChatHistory(_, id string) ([]chat.Item, error) {
	return p.records[id], nil
}

func itemTexts(items []chat.Item) string {
	out := make([]string, len(items))
	for i, it := range items {
		out[i] = it.Text
	}
	return strings.Join(out, "|")
}

func TestConversationSpansAgentsAfterARestart(t *testing.T) {
	meta := chatSession("c1")
	meta.AgentSessionID = "rec-2"
	meta.EarlierConversations = []config.EarlierConversation{{AdapterID: "old", ResumeID: "rec-1", ToModel: "M"}}
	a, _ := newChatTestApp(t, meta)
	prov := &recordProvider{records: map[string][]chat.Item{
		"rec-1": {{Kind: "user", ID: "1", UUID: "u1", Text: "start"}, {Kind: "assistant", ID: "2", Text: "ok"}},
		"rec-2": {{Kind: "user", ID: "1", UUID: "u2", Text: sessionhandoff.WrapInline("Old", "# Hand-off: x\n\n## User\n\nstart", "more")}},
	}}
	a.chatProviderFor = func(string) (core.ChatProvider, bool) { return prov, true }

	st := a.GetChatState("c1")
	if got := itemTexts(st.Items); got != "start|ok|Handed off from old to fake · M|more" {
		t.Fatal(got)
	}
	text, start := a.chatTranscript(meta, 9, -1)
	if text != " M]\n\n> more"[1:] && !strings.HasSuffix(text, "> more") {
		t.Fatalf("the end of the text: %q", text)
	}
	if before, _ := a.chatTranscript(meta, 1000, start); before == "" || strings.HasSuffix(before, "> more") {
		t.Fatalf("paging back: %q", before)
	}
	if held, ok := a.sessionHolding("rec-1"); !ok || held.ID != "c1" {
		t.Fatalf("an earlier part is the chat's: %+v", held)
	}
}

func TestLostEarlierConversationIsFoundFromItsCopy(t *testing.T) {
	a, _ := newChatTestApp(t)
	home, _ := os.UserHomeDir()
	cwd := t.TempDir()
	dir := filepath.Join(home, ".claude", "projects", "-work")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	said := "please make the settings page remember which section was open"
	line := func(text string) string {
		return `{"type":"user","uuid":"u1","cwd":"` + cwd + `","message":{"role":"user","content":"` + text + `"}}` + "\n"
	}
	for name, body := range map[string]string{"orig": line(said), "unrelated": line("something else entirely, at some length")} {
		if err := os.WriteFile(filepath.Join(dir, name+".jsonl"), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	brief := sessionhandoff.Brief(sessionhandoff.Source{Name: "s", Agent: "Claude Code"},
		[]sessionhandoff.Item{{Kind: "user", Text: said}}, sessionhandoff.Options{})
	message := sessionhandoff.WrapInline(agentName("claude"), brief, "go on")

	rec, ok := a.findHandedConversation(cwd, message, map[string]bool{})
	if !ok || rec.AdapterID != "claude" || rec.ResumeID != "orig" {
		t.Fatalf("found: %+v %v", rec, ok)
	}
	if _, ok := a.findHandedConversation(cwd, message, map[string]bool{"orig": true}); ok {
		t.Fatal("one already known isn't found again")
	}
	if _, ok := a.findHandedConversation(t.TempDir(), message, map[string]bool{}); ok {
		t.Fatal("held in another folder")
	}
}

func TestDeletingAForkLeavesWhatItsOriginalShows(t *testing.T) {
	shared := []config.EarlierConversation{{AdapterID: "claude", ResumeID: "shared"}}
	fork := config.SessionMeta{ID: "f", AgentCLI: "codex", AgentSessionID: "own", EarlierConversations: shared}
	left := []config.SessionMeta{{ID: "o", AgentCLI: "codex", AgentSessionID: "x", EarlierConversations: shared}}
	got := unsharedRecords(sessionRecords(fork), left)
	if len(got) != 1 || got[0].id != "own" {
		t.Fatalf("records to delete: %+v", got)
	}
}
