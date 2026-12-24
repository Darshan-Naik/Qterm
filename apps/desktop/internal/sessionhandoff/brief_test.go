package sessionhandoff

import (
	"fmt"
	"strings"
	"testing"
)

func TestBrief_KeepsUserAndAgent(t *testing.T) {
	out := Brief(Source{Name: "sess", Cwd: "/tmp/repo", Agent: "claude"}, []Item{
		{Kind: "user", Text: "fix the bug"},
		{Kind: "assistant", Text: "Looking into it."},
		{Kind: "tool", Name: "Bash", Summary: "go test", Status: "done"},
		{Kind: "thinking", Text: "ignored"},
	}, Options{})
	if out == "" {
		t.Fatal("expected brief")
	}
	if !strings.Contains(out, "## User") || !strings.Contains(out, "## Agent") || !strings.Contains(out, "- Bash:") {
		t.Fatalf("missing parts: %s", out)
	}
	if strings.Contains(out, "ignored") {
		t.Fatal("thinking should be omitted")
	}
}

func TestBrief_EmptyWithoutUser(t *testing.T) {
	if Brief(Source{Name: "s"}, []Item{{Kind: "assistant", Text: "hi"}}, Options{}) != "" {
		t.Fatal("expected empty")
	}
}

func TestReadToolPrompt(t *testing.T) {
	out := ReadToolPrompt("abc123", PromptNew)
	if out == "" || !strings.Contains(out, "read_handoff") || !strings.Contains(out, "abc123") {
		t.Fatalf("bad prompt: %s", out)
	}
	if ReadToolPrompt("", PromptNew) != PromptNew {
		t.Fatal("empty id should return instructions only")
	}
}

func TestBriefTooLongKeepsWhatMatters(t *testing.T) {
	long := strings.Repeat("w", 400)
	items := []Item{{Kind: "user", Text: "the first request"}}
	for i := range 20 {
		items = append(items,
			Item{Kind: "assistant", Text: fmt.Sprintf("reply %02d %s", i, long)},
			Item{Kind: "tool", Name: "Bash", Summary: fmt.Sprintf("step %02d %s", i, long[:200])},
		)
	}
	items = append(items, Item{Kind: "user", Text: "the last request"})
	out := Brief(Source{SessionID: "s-1", Name: "s"}, items, Options{Limit: 2500, CanLookUp: true})
	for _, want := range []string{"the first request", "the last request", "reply 19", " left out]", "read_session_output", `"s-1"`} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q", want)
		}
	}
	if strings.Contains(out, "reply 00") || strings.Contains(out, "step 05") {
		t.Error("kept more than fits")
	}
	if first, last := strings.Index(out, "the first request"), strings.Index(out, "the last request"); first > last {
		t.Error("out of order")
	}
	if strings.Contains(Brief(Source{SessionID: "s-1"}, items, Options{Limit: 2500}), "read_session_output") {
		t.Error("told a reader without the tools to use them")
	}
}

func TestClipKeepsWholeCharacters(t *testing.T) {
	if got := clip("ééé", 3); !strings.HasPrefix(got, "é\n[… 4 more") {
		t.Fatalf("%q", got)
	}
}
