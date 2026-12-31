package agentusage

import (
	"testing"
	"time"
)

func TestAResetWindowSaysNothingAboutNow(t *testing.T) {
	now := time.Now()
	got := current(&Limits{Windows: []Window{
		{Label: "5-hour", UsedPercent: 100, ResetsAtMs: now.Add(-time.Minute).UnixMilli()},
		{Label: "Weekly", UsedPercent: 40, ResetsAtMs: now.Add(time.Hour).UnixMilli()},
		{Label: "Credits", UsedPercent: 10},
	}}, now)
	if len(got) != 2 || got[0].Label != "Weekly" || got[1].Label != "Credits" {
		t.Fatalf("current = %+v", got)
	}
	if current(nil, now) != nil {
		t.Fatal("no limits is none")
	}
}
