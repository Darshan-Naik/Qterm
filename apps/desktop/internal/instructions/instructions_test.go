package instructions

import (
	"strings"
	"testing"
)

func TestResolve(t *testing.T) {
	spec := Spec{
		Shared:  " Keep answers short. ",
		ByAgent: map[string]string{"claude": " Prefer Go. ", "codex": ""},
	}
	got := Resolve(spec, "claude")
	want := "Keep answers short.\n\nPrefer Go."
	if got != want {
		t.Fatalf("Resolve = %q, want %q", got, want)
	}
	if Resolve(spec, "codex") != "Keep answers short." {
		t.Fatalf("empty per-agent should fall back to shared only")
	}
	if Resolve(Spec{}, "claude") != "" {
		t.Fatalf("empty spec should resolve empty")
	}
}

func TestSanitize(t *testing.T) {
	got := Sanitize(Spec{
		Shared:  "  hi  ",
		ByAgent: map[string]string{" a ": " x ", "b": "  ", "": "nope"},
	})
	if got.Shared != "hi" || len(got.ByAgent) != 1 || got.ByAgent["a"] != "x" {
		t.Fatalf("Sanitize = %+v", got)
	}
}

func TestWrapPrompt(t *testing.T) {
	got := WrapPrompt("Be brief.", "Hello")
	if !strings.Contains(got, "Standing instructions") || !strings.Contains(got, "Be brief.") || !strings.Contains(got, "Hello") {
		t.Fatalf("WrapPrompt = %q", got)
	}
	if WrapPrompt("", "Hello") != "Hello" {
		t.Fatalf("empty instructions should pass prompt through")
	}
}
