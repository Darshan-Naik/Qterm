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
}

func TestNextRunCronHourly(t *testing.T) {
	from := time.Date(2026, 1, 1, 12, 5, 0, 0, time.Local)
	next, err := NextRunAfter(Schedule{Kind: "cron", Expr: "0 * * * *"}, from)
	if err != nil {
		t.Fatal(err)
	}
	want := time.Date(2026, 1, 1, 13, 0, 0, 0, time.Local)
	if !next.Equal(want) {
		t.Fatalf("got %v want %v", next, want)
	}
}

func TestPreviewBadCron(t *testing.T) {
	p := PreviewSchedule(Schedule{Kind: "cron", Expr: "bad"})
	if p.OK {
		t.Fatal("expected failure")
	}
}
