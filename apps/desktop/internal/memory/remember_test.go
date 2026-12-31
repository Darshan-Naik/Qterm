package memory

import (
	"testing"
	"time"
)

func TestRemember(t *testing.T) {
	now := time.Date(2026, 5, 4, 0, 0, 0, 0, time.UTC)
	got, err := Remember("", "2026-05-01: Reply in\n Hindi", nil, now)
	if err != nil || got != "- 2026-05-04: Reply in Hindi" {
		t.Fatalf("%q %v", got, err)
	}
	got, err = Remember(got+"\n- 2026-05-02: Merge on green\n", "Reply in English", []string{"in Hindi"}, now)
	if err != nil || got != "- 2026-05-02: Merge on green\n- 2026-05-04: Reply in English" {
		t.Fatalf("%q %v", got, err)
	}
	for _, piece := range []string{"nowhere", "- 2026"} {
		if _, err := Remember(got, "x", []string{piece}, now); err == nil {
			t.Errorf("%q isn't one line", piece)
		}
	}
}
