package pullrequest

import (
	"strings"
	"testing"
)

func briefPR() *Detail {
	return &Detail{Summary: Summary{Number: 7, Title: "Add thing", URL: "https://github.com/o/r/pull/7", HeadRefName: "feat/x", BaseRefName: "main"}}
}

func TestBuildChecksBrief(t *testing.T) {
	text := BuildChecksBrief(briefPR(),
		[]Check{{Name: "test", URL: "https://x/1"}, {Name: "lint"}},
		[]string{"line with ``` fence\nerror: boom", ""})
	for _, want := range []string{"PR #7 Add thing", "`git diff main...HEAD`", "## test", "https://x/1", "````\nline with ``` fence\nerror: boom\n````", "## lint", "No log available"} {
		if !strings.Contains(text, want) {
			t.Errorf("missing %q in:\n%s", want, text)
		}
	}
}

func TestBuildReviewBrief(t *testing.T) {
	text := BuildReviewBrief(briefPR(), []ReviewThread{
		{Path: "a.go", Line: 12, Side: "right", DiffHunk: "@@ -1,6 +1,6 @@\n 1\n 2\n 3\n 4\n-5\n+6", Comments: []Comment{{Author: "rev", Body: " rename this "}}},
		{Path: "b.go", Line: 4, Side: "left", Outdated: true, Comments: []Comment{{Author: "rev", Body: "why?"}, {Author: "me", Body: "because"}}},
	})
	for _, want := range []string{"## a.go:12\n", "```diff\n 3\n 4\n-5\n+6\n```", "**rev:** rename this", "## b.go:4 (base version) (outdated)", "**me:** because"} {
		if !strings.Contains(text, want) {
			t.Errorf("missing %q in:\n%s", want, text)
		}
	}
	if strings.Contains(text, " 1\n 2\n") {
		t.Error("hunk not trimmed to its tail")
	}
}

func TestExcerptLogKeepsEndAndEarlierErrors(t *testing.T) {
	var lines []string
	lines = append(lines, "error: first cause")
	for i := 0; i < 200; i++ {
		lines = append(lines, "noise")
	}
	lines = append(lines, "the end")
	out := excerptLog(strings.Join(lines, "\n"))
	if !strings.HasPrefix(out, "error: first cause\n…") || !strings.HasSuffix(out, "the end") {
		t.Fatalf("excerpt: %q", out[:60])
	}
	if strings.Count(out, "noise") != logBriefLines-1 {
		t.Fatalf("tail size = %d", strings.Count(out, "noise"))
	}
}
