package claude

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

// forkFixture puts the transcript fixture where the CLI would keep it.
func forkFixture(t *testing.T) (cwd, dir string) {
	t.Helper()
	home := t.TempDir()
	t.Setenv("HOME", home)
	cwd = "/Users/me/app"
	dir = filepath.Join(home, ".claude", "projects", encodeProjectPath(cwd))
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile(filepath.Join("testdata", "chat", "transcript.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "orig.jsonl"), b, 0o644); err != nil {
		t.Fatal(err)
	}
	return cwd, dir
}

func chainKinds(t *testing.T, path string) []string {
	t.Helper()
	entries, err := readTranscript(path)
	if err != nil {
		t.Fatal(err)
	}
	out := []string{}
	for _, it := range transcriptItems(entries.messages) {
		out = append(out, it.Kind+":"+it.Text)
	}
	return out
}

func TestForkChatStopsShortOfAMessage(t *testing.T) {
	cwd, dir := forkFixture(t)
	p := chatProvider{}
	id, err := p.ForkChat(core.ChatForkOptions{Cwd: cwd, ResumeID: "orig", BeforeUUID: "u8"})
	if err != nil || id == "" {
		t.Fatalf("fork: %q %v", id, err)
	}
	path := filepath.Join(dir, id+".jsonl")
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	text := string(b)
	for _, gone := range []string{"/review", "abandoned branch", `"leafUuid"`, `"uuid":"u1"`} {
		if strings.Contains(text, gone) {
			t.Fatalf("copy still has %q:\n%s", gone, text)
		}
	}
	kinds := chainKinds(t, path)
	if len(kinds) == 0 || kinds[0] != "user:Fix the notes file" {
		t.Fatalf("copy chain = %v", kinds)
	}
	for _, k := range kinds {
		if strings.Contains(k, "/review") {
			t.Fatalf("copy chain reaches the cut message: %v", kinds)
		}
	}
	// The original is untouched.
	if orig := chainKinds(t, filepath.Join(dir, "orig.jsonl")); len(orig) <= len(kinds) {
		t.Fatalf("original changed: %v", orig)
	}
}

func TestForkChatWholeAndByText(t *testing.T) {
	cwd, dir := forkFixture(t)
	p := chatProvider{}
	whole, err := p.ForkChat(core.ChatForkOptions{Cwd: cwd, ResumeID: "orig"})
	if err != nil {
		t.Fatal(err)
	}
	got := chainKinds(t, filepath.Join(dir, whole+".jsonl"))
	want := chainKinds(t, filepath.Join(dir, "orig.jsonl"))
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Fatalf("whole copy = %v\nwant %v", got, want)
	}
	// The first message has nothing before it.
	if id, err := p.ForkChat(core.ChatForkOptions{Cwd: cwd, ResumeID: "orig", BeforeText: "Fix the notes"}); err != nil || id != "" {
		t.Fatalf("first message: %q %v", id, err)
	}
	if _, err := p.ForkChat(core.ChatForkOptions{Cwd: cwd, ResumeID: "orig", BeforeText: "never said"}); err != errNoMessage {
		t.Fatalf("unknown message: %v", err)
	}
	if _, err := p.ForkChat(core.ChatForkOptions{Cwd: cwd, ResumeID: "missing", BeforeUUID: "u8"}); err != errNoTranscript {
		t.Fatalf("missing transcript: %v", err)
	}
	if err := p.DiscardChat(cwd, whole); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, whole+".jsonl")); !os.IsNotExist(err) {
		t.Fatal("discarded copy still there")
	}
}
