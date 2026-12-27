package delegation

import (
	"strings"
	"testing"
)

func TestMarkersSurviveAnyName(t *testing.T) {
	got := FormatTask("Fix [a] · b\nnow", "s1", "  Look at it.  ")
	if !strings.HasPrefix(got, "[Task from session · Fix [a b now · id s1]\n\nLook at it.\n\n(From another agent session") {
		t.Fatalf("task: %q", got)
	}
	got = FormatReport(HeldUp, "Review", "s2", "")
	if !strings.HasPrefix(got, "[Delegated task held up · Review · id s2]\n\n(no details)\n\n(From the app") {
		t.Fatalf("report: %q", got)
	}
}

func TestIsMessage(t *testing.T) {
	for _, text := range []string{FormatTask("Fix [a] · b", "s1", "Look"), FormatReport(HeldUp, "Review", "s2", ""), FormatReport(Done, "x", "s3", "ok")} {
		if !IsMessage(text) {
			t.Errorf("not told apart: %q", text)
		}
	}
	if IsMessage("[Task from session] what is this?") {
		t.Error("took the user's own words")
	}
}
