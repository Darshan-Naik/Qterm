package agentusage

import (
	"testing"
	"time"
)

func TestSpentUntil(t *testing.T) {
	now := time.UnixMilli(1_900_000_000_000)
	in := func(h int) int64 { return now.Add(time.Duration(h) * time.Hour).UnixMilli() }
	session := Window{UsedPercent: 99, ResetsAtMs: in(2), Kind: KindSession}
	week := Window{UsedPercent: 100, ResetsAtMs: in(50), Kind: KindWeekly}
	model := Window{UsedPercent: 100, ResetsAtMs: in(90), Kind: KindWeekly, Scoped: true}
	extra := Window{UsedPercent: 100, ResetsAtMs: in(300), Kind: KindExtra}
	for name, c := range map[string]struct {
		windows []Window
		want    int64
	}{
		"the last of the spent":      {[]Window{session, week, extra}, in(50)},
		"not one model's":            {[]Window{session, model}, in(2)},
		"one model's when it is all": {[]Window{{UsedPercent: 40, ResetsAtMs: in(1)}, model}, in(90)},
		"nothing spent":              {[]Window{{UsedPercent: 98, ResetsAtMs: in(1)}}, 0},
		"already reset":              {[]Window{{UsedPercent: 100, ResetsAtMs: in(-1)}}, 0},
	} {
		if got := spentUntil(&Limits{Windows: c.windows}, now); got != c.want {
			t.Errorf("%s: %d, want %d", name, got, c.want)
		}
	}
	if spentUntil(nil, now) != 0 {
		t.Error("no limits to go by")
	}
}

func TestReadResetKeepsTheMoment(t *testing.T) {
	if r := readReset(float64(1_900_000_000), 0); r.ms != 1_900_000_000_000 || r.label == "" {
		t.Errorf("seconds: %+v", r)
	}
	if r := readReset("in a while", 0); r.ms != 0 || r.label != "in a while" {
		t.Errorf("words: %+v", r)
	}
}
