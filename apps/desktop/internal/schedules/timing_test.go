package automations

import (
	"testing"
	"time"
)

func TestNextRunInterval(t *testing.T) {
	from := time.Date(2026, 1, 1, 12, 0, 0, 0, time.Local)
	next, err := NextRunAfter(Schedule{Kind: "interval", EveryMinutes: 30}, from)
	if err != nil {
		t.Fatal(err)
	}
	if !next.Equal(from.Add(30 * time.Minute)) {
		t.Fatalf("got %v", next)
	}
	if _, err := NextRunAfter(Schedule{Kind: "interval", EveryMinutes: 0}, from); err == nil {
		t.Fatal("expected error for 0 interval")
	}
	if _, err := NextRunAfter(Schedule{Kind: "interval", EveryMinutes: MaxIntervalMinutes + 1}, from); err == nil {
		t.Fatal("expected error for >1 year interval")
	}
}

func TestNextRunCronHourlyAndSteppedRange(t *testing.T) {
	from := time.Date(2026, 1, 1, 12, 5, 0, 0, time.Local)
	next, err := NextRunAfter(Schedule{Kind: "cron", Expr: "0 * * * *"}, from)
	if err != nil {
		t.Fatal(err)
	}
	want := time.Date(2026, 1, 1, 13, 0, 0, 0, time.Local)
	if !next.Equal(want) {
		t.Fatalf("got %v want %v", next, want)
	}

	// Stepped range: 9-17/2 -> 9, 11, 13, 15, 17.
	next, err = NextRunAfter(Schedule{Kind: "cron", Expr: "0 9-17/2 * * *"}, from)
	if err != nil {
		t.Fatal(err)
	}
	if !next.Equal(want) {
		t.Fatalf("stepped range: got %v want %v", next, want)
	}
}

func TestNextRunCronSundayAsSeven(t *testing.T) {
	// 2026-01-03 is Saturday; next Sunday is 2026-01-04.
	from := time.Date(2026, 1, 3, 12, 0, 0, 0, time.Local)
	next, err := NextRunAfter(Schedule{Kind: "cron", Expr: "30 10 * * 7"}, from)
	if err != nil {
		t.Fatal(err)
	}
	want := time.Date(2026, 1, 4, 10, 30, 0, 0, time.Local)
	if !next.Equal(want) {
		t.Fatalf("dow=7: got %v want %v", next, want)
	}
}

func TestNextRunCronDomOrDowSemantics(t *testing.T) {
	// 2026-01-01 is Thursday. "0 9 15 * 1" -> either the 15th OR any Monday (2026-01-05).
	from := time.Date(2026, 1, 1, 10, 0, 0, 0, time.Local)
	next, err := NextRunAfter(Schedule{Kind: "cron", Expr: "0 9 15 * 1"}, from)
	if err != nil {
		t.Fatal(err)
	}
	want := time.Date(2026, 1, 5, 9, 0, 0, 0, time.Local)
	if !next.Equal(want) {
		t.Fatalf("dom||dow: got %v want %v", next, want)
	}
}

func TestNextRunCronLeapDay(t *testing.T) {
	from := time.Date(2026, 1, 1, 0, 0, 0, 0, time.Local)
	next, err := NextRunAfter(Schedule{Kind: "cron", Expr: "0 9 29 2 *"}, from)
	if err != nil {
		t.Fatal(err)
	}
	want := time.Date(2028, 2, 29, 9, 0, 0, 0, time.Local)
	if !next.Equal(want) {
		t.Fatalf("leap day: got %v want %v", next, want)
	}
}

func TestPreviewBadCron(t *testing.T) {
	for _, bad := range []string{"bad", "0 25 * * *", "0 9 * * 8", "*/0 * * * *", "5-2 * * * *", "0 9 * * MOO", "0 9 * MON *", "JAN 9 * * *", "0 9 * * FRI-MON"} {
		p := PreviewSchedule(Schedule{Kind: "cron", Expr: bad})
		if p.OK {
			t.Errorf("expected failure for %q", bad)
		}
	}
}

func TestNextRunCronNames(t *testing.T) {
	from := time.Date(2026, 1, 1, 10, 0, 0, 0, time.Local) // a Thursday
	for _, c := range []struct {
		expr string
		want time.Time
	}{
		{"0 9 * * MON-FRI", time.Date(2026, 1, 2, 9, 0, 0, 0, time.Local)},
		{"0 9 * * mon,Wed", time.Date(2026, 1, 5, 9, 0, 0, 0, time.Local)},
		{"0 9 * * SAT-SUN", time.Date(2026, 1, 3, 9, 0, 0, 0, time.Local)},
		{"0 9 1 JUL *", time.Date(2026, 7, 1, 9, 0, 0, 0, time.Local)},
		{"0 9 1 FEB-DEC/3 *", time.Date(2026, 2, 1, 9, 0, 0, 0, time.Local)},
	} {
		next, err := NextRunAfter(Schedule{Kind: "cron", Expr: c.expr}, from)
		if err != nil || !next.Equal(c.want) {
			t.Errorf("%s: got %v %v, want %v", c.expr, next, err, c.want)
		}
	}
}
