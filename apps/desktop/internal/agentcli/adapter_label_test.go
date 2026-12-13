package agentcli

import "testing"

func TestIsAdapterLabel(t *testing.T) {
	for _, want := range []string{"claude", "Claude Code", "codex", "agy", "Antigravity", "gemini", "cursor"} {
		if !IsAdapterLabel(want) {
			t.Errorf("IsAdapterLabel(%q) = false, want true", want)
		}
	}
	for _, reject := range []string{"", "fix auth bug", "refactor usage"} {
		if IsAdapterLabel(reject) {
			t.Errorf("IsAdapterLabel(%q) = true, want false", reject)
		}
	}
}
