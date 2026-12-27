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
