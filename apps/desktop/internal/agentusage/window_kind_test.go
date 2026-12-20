package agentusage

import "testing"

func TestWindowKindForMinutes(t *testing.T) {
	cases := []struct {
		minutes float64
		want    WindowKind
	}{
		{0, ""},
		{-5, ""},
		{300, WindowKindSession},
		{1440, WindowKindDaily},
		{10080, WindowKindWeekly},
		{43200, WindowKindMonthly},
	}
	for _, c := range cases {
		if got := windowKindForMinutes(c.minutes); got != c.want {
			t.Errorf("windowKindForMinutes(%v) = %q, want %q", c.minutes, got, c.want)
		}
	}
}

func TestClaudeTextWindowKind(t *testing.T) {
	cases := []struct {
		label  string
		kind   WindowKind
		scoped bool
	}{
		{"Current session", WindowKindSession, false},
		{"Current week (all models)", WindowKindWeekly, false},
		{"Current week (Opus)", WindowKindWeekly, true},
		{"Current week", WindowKindWeekly, false},
		{"Extra usage", WindowKindExtra, false},
		{"Something else", "", false},
	}
	for _, c := range cases {
		kind, scoped := claudeTextWindowKind(c.label)
		if kind != c.kind || scoped != c.scoped {
			t.Errorf("claudeTextWindowKind(%q) = %q,%v want %q,%v", c.label, kind, scoped, c.kind, c.scoped)
		}
	}
}

func TestZCodeKind(t *testing.T) {
	cases := []struct {
		row    zcodeRow
		kind   WindowKind
		scoped bool
	}{
		{zcodeRow{Type: "TOKENS_LIMIT", Unit: 3.0}, WindowKindSession, false},
		{zcodeRow{Type: "tokens_limit", Unit: 6.0}, WindowKindWeekly, false},
		{zcodeRow{Type: "TOKENS_LIMIT", Unit: 9.0}, "", false},
		{zcodeRow{Type: "TIME_LIMIT"}, WindowKindMonthly, true},
		{zcodeRow{}, "", false},
	}
	for _, c := range cases {
		kind, scoped := zcodeKind(c.row)
		if kind != c.kind || scoped != c.scoped {
			t.Errorf("zcodeKind(%+v) = %q,%v want %q,%v", c.row, kind, scoped, c.kind, c.scoped)
		}
	}
}

func TestClaudeOAuthWindowsTagged(t *testing.T) {
	pct := func(v float64) *float64 { return &v }
	u := claudeOAuthUsage{
		FiveHour:     &claudeRateWindow{Utilization: pct(40)},
		SevenDay:     &claudeRateWindow{Utilization: pct(60)},
		SevenDayOpus: &claudeRateWindow{Utilization: pct(90)},
	}
	got := u.windows()
	want := []struct {
		kind   WindowKind
		scoped bool
	}{{WindowKindSession, false}, {WindowKindWeekly, false}, {WindowKindWeekly, true}}
	if len(got) != len(want) {
		t.Fatalf("windows %#v", got)
	}
	for i, w := range want {
		if got[i].Kind != w.kind || got[i].Scoped != w.scoped {
			t.Errorf("window %d (%s) = %q,%v want %q,%v", i, got[i].Label, got[i].Kind, got[i].Scoped, w.kind, w.scoped)
		}
	}
}
