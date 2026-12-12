package sessionhandoff

import "testing"

func TestBrief_KeepsUserAndAgent(t *testing.T) {
	out := Brief("sess", "/tmp/repo", "claude", []Item{
		{Kind: "user", Text: "fix the bug"},
		{Kind: "assistant", Text: "Looking into it."},
		{Kind: "tool", Name: "Bash", Summary: "go test", Status: "done"},
		{Kind: "thinking", Text: "ignored"},
	})
	if out == "" {
		t.Fatal("expected brief")
	}
	if !contains(out, "## User") || !contains(out, "## Agent") || !contains(out, "- Bash:") {
		t.Fatalf("missing parts: %s", out)
	}
	if contains(out, "ignored") {
		t.Fatal("thinking should be omitted")
	}
}

func TestBrief_EmptyWithoutUser(t *testing.T) {
	if Brief("s", "/tmp", "x", []Item{{Kind: "assistant", Text: "hi"}}) != "" {
		t.Fatal("expected empty")
	}
}

func TestReadToolPrompt(t *testing.T) {
	out := ReadToolPrompt("abc123", PromptNew)
	if out == "" || !contains(out, "read_handoff") || !contains(out, "abc123") {
		t.Fatalf("bad prompt: %s", out)
	}
	if ReadToolPrompt("", PromptNew) != PromptNew {
		t.Fatal("empty id should return instructions only")
	}
}

func contains(s, sub string) bool {
	return len(s) >= len(sub) && (s == sub || len(sub) == 0 || indexOf(s, sub) >= 0)
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
