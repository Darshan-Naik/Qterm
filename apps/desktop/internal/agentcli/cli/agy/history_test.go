package agy

import (
	"os"
	"path/filepath"
	"testing"

	"qterm/internal/agentcli/core"
)

func TestListSessionsAndResume(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)

	cliDir := filepath.Join(home, ".gemini", "antigravity-cli")
	brainDir := filepath.Join(cliDir, "brain")
	for _, id := range []string{"conv-1", "conv-2"} {
		logsDir := filepath.Join(brainDir, id, ".system_generated", "logs")
		if err := os.MkdirAll(logsDir, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	// Write a transcript hit only in conv-1's full transcript.
	transcript := `{"type":"assistant","text":"Configured webhook retry backoff with jitter"}` + "\n"
	if err := os.WriteFile(
		filepath.Join(brainDir, "conv-1", ".system_generated", "logs", "transcript_full.jsonl"),
		[]byte(transcript), 0o644,
	); err != nil {
		t.Fatal(err)
	}

	// conv-gone has no brain directory, so it must be filtered out.
	history := `{"display":"/clear","workspace":"/tmp/app","conversationId":"conv-1","timestamp":1700000000}
{"display":"fix auth middleware","workspace":"/tmp/app","conversationId":"conv-1","timestamp":1700000005000}
{"display":"add dark mode tokens","workspace":"/tmp/web","conversationId":"conv-2","timestamp":"2026-01-15T10:30:00Z"}
{"display":"cleaned up convo","workspace":"/tmp/old","conversationId":"conv-gone","timestamp":1700000099000}
{"display":"missing workspace","conversationId":"conv-bad","timestamp":1700000099000}
not-json
`
	if err := os.WriteFile(filepath.Join(cliDir, "history.jsonl"), []byte(history), 0o644); err != nil {
		t.Fatal(err)
	}

	a := New()

	all, err := a.ListSessions(core.SessionQuery{Limit: 10})
	if err != nil {
		t.Fatalf("ListSessions: %v", err)
	}
	if len(all) != 2 {
		t.Fatalf("expected 2 live sessions, got %d: %+v", len(all), all)
	}
	// conv-2 has 2026 timestamp so it ranks first by recency.
	if all[0].ID != "conv-2" || all[1].ID != "conv-1" {
		t.Fatalf("unexpected order: %+v", all)
	}
	if all[1].Title != "fix auth middleware" {
		t.Fatalf("expected non-slash title, got %q", all[1].Title)
	}

	// Query matching title.
	titleHits, err := a.ListSessions(core.SessionQuery{Query: "auth middleware", Limit: 10})
	if err != nil {
		t.Fatal(err)
	}
	if len(titleHits) != 1 || titleHits[0].ID != "conv-1" || titleHits[0].Match != "title" {
		t.Fatalf("title hits: %+v", titleHits)
	}

	// Query matching transcript body only.
	bodyHits, err := a.ListSessions(core.SessionQuery{Query: "webhook retry", Limit: 10})
	if err != nil {
		t.Fatal(err)
	}
	if len(bodyHits) != 1 || bodyHits[0].ID != "conv-1" || bodyHits[0].Match != "body" {
		t.Fatalf("body hits: %+v", bodyHits)
	}

	// Resume existing conversation.
	spec, err := a.Resume("conv-1")
	if err != nil {
		t.Fatalf("Resume: %v", err)
	}
	if spec.Command != "agy --conversation conv-1" || spec.Cwd != "/tmp/app" || spec.Title != "fix auth middleware" {
		t.Fatalf("unexpected resume spec: %+v", spec)
	}

	// Resume empty id fails.
	if _, err := a.Resume(""); err != core.ErrResumeUnsupported {
		t.Fatalf("expected ErrResumeUnsupported, got %v", err)
	}
}

func TestMapHookNormalizesToolNames(t *testing.T) {
	a := New()
	cases := []struct {
		rawTool  string
		wantTool string
		nested   bool
	}{
		{"read_file", "Read", false},
		{"edit_file", "Edit", false},
		{"write_file", "Write", false},
		{"run_command", "Bash", false},
		{"search_web", "WebSearch", false},
		{"invoke_subagent", "Agent", false},
		{"read_file", "Read", true},
		{"custom_tool", "custom_tool", false},
	}

	for _, tc := range cases {
		raw := map[string]any{
			"hook_event_name": "PostToolUse",
			"conversationId":  "c1",
			"cwd":             "/tmp/app",
		}
		if tc.nested {
			raw["toolCall"] = map[string]any{"id": "tc-1", "name": tc.rawTool}
		} else {
			raw["tool_name"] = tc.rawTool
		}
		intents := a.MapHook(raw)
		if len(intents) == 0 {
			t.Fatalf("no intents for %+v", tc)
		}
		got, _ := intents[0].Payload["tool"].(string)
		if got != tc.wantTool {
			t.Errorf("rawTool=%q nested=%v: got tool %q, want %q", tc.rawTool, tc.nested, got, tc.wantTool)
		}
	}
}

func TestSignInCommandAndFeatures(t *testing.T) {
	a := adapter{}
	if got := a.SignInCommand(); got != "sh -c 'agy; agy login --status'" {
		t.Fatalf("SignInCommand = %q", got)
	}
	f := a.Features()
	if !f.Chat || !f.Resume {
		t.Fatalf("unexpected features: %+v", f)
	}
}

func TestSavedConversationsJoinTheHistory(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	saved := `{"conversations":{
		"chat-1":{"summary":{"Title":"Fix login","NumSteps":4,"WorkspaceURIs":["file:///work/my%20app"],"UpdatedAt":"2026-12-20T10:00:00Z"}},
		"inner":{"is_internal":true,"summary":{"Title":"x","NumSteps":4,"WorkspaceURIs":["file:///work"]}},
		"empty":{"summary":{"Title":"y","NumSteps":0,"WorkspaceURIs":["file:///work"]}},
		"odd":7}}`
	if err := os.MkdirAll(filepath.Dir(agySavedPath()), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(agySavedPath(), []byte(saved), 0o600); err != nil {
		t.Fatal(err)
	}
	transcript := agyTranscriptPath("chat-1")
	if err := os.MkdirAll(filepath.Dir(transcript), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(transcript, []byte(`{"content":"hi"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	list, err := adapter{}.ListSessions(core.SessionQuery{})
	if err != nil || len(list) != 1 {
		t.Fatalf("list: %+v %v", list, err)
	}
	if list[0].ID != "chat-1" || list[0].Title != "Fix login" || list[0].Cwd != "/work/my app" || list[0].UpdatedAt == 0 {
		t.Fatalf("session: %+v", list[0])
	}
	files := adapter{}.TranscriptFiles()
	if len(files) != 1 || files[0] != transcript {
		t.Fatalf("files: %v", files)
	}
	if s, ok := (adapter{}).TranscriptSession(transcript); !ok || s.ID != "chat-1" {
		t.Fatalf("session of a file: %+v %v", s, ok)
	}
	if (adapter{}).TranscriptPath("", "../../etc") != "" {
		t.Fatal("an id must not name a path")
	}
}
