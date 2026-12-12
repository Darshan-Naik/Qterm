package computeruse

import "testing"

func TestBlockedEffect(t *testing.T) {
	if got := BlockedEffect("cmd+q"); got == "" {
		t.Fatal("expected quit block")
	}
	if got := BlockedEffect("cmd+s"); got != "" {
		t.Fatalf("save should be allowed, got %q", got)
	}
	if got := BlockedEffect("Command+Shift+Q"); got == "" {
		t.Fatal("expected logout block")
	}
}
