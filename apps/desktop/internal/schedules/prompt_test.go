package schedules

import (
	"strings"
	"testing"

	"qterm/internal/bots"
)

func TestFormatScheduledPrompt(t *testing.T) {
	got := FormatScheduledPrompt("Night]ly\nrun", " check it ", NotifyAlways, false)
	if got != "[Scheduled run · Night ly run]\ncheck it" || !IsScheduledPrompt(got) {
		t.Fatalf("%q", got)
	}
	if got = FormatScheduledPrompt("", "p", NotifyOnAlert, false); !strings.Contains(got, "[Scheduled run · Schedule]") || !strings.Contains(got, "notify_user") {
		t.Fatalf("%q", got)
	}
	// A bot may answer with nothing, however it notifies.
	for _, notify := range []string{NotifyAlways, NotifyOnAlert, NotifyNever} {
		if got = FormatScheduledPrompt("n", "p", notify, true); !strings.Contains(got, "\""+bots.NothingToSay+"\"") {
			t.Fatalf("%s: %q", notify, got)
		}
	}
}
