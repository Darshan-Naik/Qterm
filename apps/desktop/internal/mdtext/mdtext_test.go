package mdtext

import (
	"strings"
	"testing"
)

func TestFirstLine(t *testing.T) {
	tests := []struct{ name, in, want string }{
		{"empty", "", ""},
		{"heading", "\n## Done ##\nmore", "Done"},
		{"bold opening keeps its marks", "**Merged** the PR", "**Merged** the PR"},
		{"bullet and task", "- [x] shipped it", "shipped it"},
		{"quote", "> > careful", "careful"},
		{"rule and front matter skipped", "---\ntitle: x\n---\n***\nReal line", "Real line"},
		{"fence marks skipped", "```go\nx := 1\n```", "x := 1"},
		{"table", "| a | b |\n|---|---|", "a · b"},
		{"comment", "<!-- note -->\ntext", "text"},
		{"number sign without a space", "#123 is fixed", "#123 is fixed"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := FirstLine(tt.in); got != tt.want {
				t.Fatalf("got %q, want %q", got, tt.want)
			}
		})
	}
}

func TestPlain(t *testing.T) {
	tests := []struct{ in, want string }{
		{"**Merged** [PR #14](https://x.dev/14) into `main`", "Merged PR #14 into main"},
		{"keep user_id and *stress* _this_ word", "keep user_id and stress this word"},
		{"code `a*b*c` stays", "code a*b*c stays"},
		{"~~old~~ new<br>line <b>bold</b>", "old new line bold"},
		{"a generic Map<Key> survives", "a generic Map<Key> survives"},
		{"cut [PR #14](https://x.dev/1…", "cut PR #14"},
		{"**Warning: it looks o…", "Warning: it looks o…"},
		{`escaped \*star\*`, "escaped *star*"},
		{"2 * 3 * 4", "2 * 3 * 4"},
	}
	for _, tt := range tests {
		if got := Plain(tt.in); got != tt.want {
			t.Errorf("Plain(%q) = %q, want %q", tt.in, got, tt.want)
		}
	}
}

func TestPreviewAndSummaryFit(t *testing.T) {
	if got := Preview("# "+strings.Repeat("é", 50), 10); got != strings.Repeat("é", 9)+"…" {
		t.Fatalf("Preview = %q", got)
	}
	long := "[label](https://example.com/" + strings.Repeat("x", 300) + ") done"
	if got := Summary(long, 40); got != long {
		t.Fatalf("a long address counted against the text: %q", got)
	}
	if got := Summary("**"+strings.Repeat("word ", 20)+"**", 20); strings.Contains(got, "*") || !strings.HasSuffix(got, "…") {
		t.Fatalf("Summary left formatting in a cut line: %q", got)
	}
}
