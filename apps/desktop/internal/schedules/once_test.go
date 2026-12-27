package schedules

import (
	"testing"
	"time"
)

func onceAt(at time.Time) Schedule {
	return Schedule{
		ID: "o", ProjectID: "p1", Name: "Later", Prompt: "Do it", SessionMode: SessionSame, SessionID: "s1",
		Timing: Timing{Kind: KindOnce, At: at.UnixMilli()}, NextRunAt: at.UnixMilli(), Enabled: true,
	}
}

func TestOnceTiming(t *testing.T) {
	now := time.Date(2026, 1, 4, 12, 0, 0, 0, time.UTC)
	later := now.Add(time.Hour)
	if next, err := NextRunAfter(Timing{Kind: KindOnce, At: later.UnixMilli()}, now); err != nil || !next.Equal(later) {
		t.Fatalf("next %v %v", next, err)
	}
	for _, at := range []int64{0, now.UnixMilli(), now.Add(-time.Hour).UnixMilli()} {
		if _, err := NextRunAfter(Timing{Kind: KindOnce, At: at}, now); err == nil {
			t.Fatalf("%d can't be waited for", at)
		}
	}
}

func TestParseMoment(t *testing.T) {
	loc := time.FixedZone("x", 5*3600+1800)
	want := time.Date(2026, 1, 4, 15, 0, 0, 0, loc)
	for _, text := range []string{
		"2026-01-04T15:00", "2026-01-04T15:00:00", "2026-01-04 15:00", "2026-01-04T09:30:00Z",
		"2026-01-04T09:30Z", "2026-01-04T09:30:00.000Z", "2026-01-04T15:00:00+05:30",
	} {
		if at, ok := ParseMoment(text, loc); !ok || !at.Equal(want) {
			t.Errorf("%s: %v %v", text, at, ok)
		}
	}
	for _, text := range []string{"", "tomorrow", "2026-01-04", "15:00"} {
		if at, ok := ParseMoment(text, loc); ok {
			t.Errorf("%q read as %v", text, at)
		}
	}
}

func TestOnceRunsOnceAndIsOver(t *testing.T) {
	host := &fakeAutoHost{alive: true, waitReply: "Done."}
	now := time.Now()
	svc := NewService([]Schedule{onceAt(now.Add(-2 * time.Hour))}, host)
	svc.tickAt(now)
	waitUntil(t, func() bool {
		s, _ := svc.Get("o")
		return len(s.Runs) == 1 && s.Runs[0].Status == StatusCompleted && !svc.IsRunning("o")
	})
	if s, _ := svc.Get("o"); s.Enabled || s.Runs[0].Trigger != TriggerScheduled {
		t.Fatalf("got %+v", s)
	}
	svc.tickAt(now.Add(time.Hour))
	if s, _ := svc.Get("o"); len(s.Runs) != 1 || svc.IsRunning("o") {
		t.Fatalf("ran again: %+v", s)
	}
}

func TestOnceADayLateIsMissed(t *testing.T) {
	now := time.Now()
	svc := NewService([]Schedule{onceAt(now.Add(-25 * time.Hour))}, &fakeAutoHost{alive: true})
	svc.tickAt(now)
	if s, _ := svc.Get("o"); s.Enabled || len(s.Runs) != 1 || s.Runs[0].Status != StatusMissed {
		t.Fatalf("got %+v", s)
	}
}

func TestOnceWaitsForItsSession(t *testing.T) {
	host := &fakeAutoHost{alive: true, busy: true}
	now := time.Now()
	start := func() *Service {
		svc := NewService([]Schedule{onceAt(now.Add(-time.Minute))}, host)
		svc.oncePoll = 5 * time.Millisecond
		svc.tickAt(now)
		time.Sleep(20 * time.Millisecond)
		if s, _ := svc.Get("o"); !s.Enabled || len(s.Runs) != 0 || !svc.IsRunning("o") {
			t.Fatalf("should be waiting: %+v", s)
		}
		return svc
	}
	idle := func(svc *Service) func() bool { return func() bool { return !svc.IsRunning("o") } }

	// The app closes meanwhile: still due the next time it opens.
	svc := start()
	svc.Stop()
	waitUntil(t, idle(svc))
	if s, _ := svc.Get("o"); !s.Enabled || len(s.Runs) != 0 {
		t.Fatalf("lost with the app: %+v", s)
	}

	svc = start()
	if err := svc.CancelRun("o"); err != nil {
		t.Fatal(err)
	}
	waitUntil(t, idle(svc))
	if s, _ := svc.Get("o"); s.Enabled || len(s.Runs) != 0 {
		t.Fatalf("called off: %+v", s)
	}

	svc = start()
	at := now.Add(time.Hour).UnixMilli()
	if _, err := svc.Update("o", Patch{Timing: &Timing{Kind: KindOnce, At: at}}); err != nil {
		t.Fatal(err)
	}
	waitUntil(t, idle(svc))
	if s, _ := svc.Get("o"); !s.Enabled || s.NextRunAt != at || len(s.Runs) != 0 {
		t.Fatalf("moved: %+v", s)
	}

	svc = start()
	host.mu.Lock()
	host.busy = false
	host.mu.Unlock()
	waitUntil(t, func() bool {
		s, _ := svc.Get("o")
		return !s.Enabled && len(s.Runs) == 1 && s.Runs[0].Status == StatusCompleted
	})
}

func TestOnceHasNoExpiryAndComesBackWithANewTime(t *testing.T) {
	svc := NewService(nil, &fakeAutoHost{})
	soon, expiry := time.Now().Add(time.Hour).UnixMilli(), time.Now().Add(24*time.Hour).UnixMilli()
	s, err := svc.Create(Input{
		ProjectID: "p1", Name: "n", Prompt: "p", Timing: Timing{Kind: KindOnce, At: soon}, ExpiresAt: &expiry,
	}, "")
	if err != nil || s.ExpiresAt != nil || s.NextRunAt != soon {
		t.Fatalf("%+v %v", s, err)
	}

	over := onceAt(time.Now().Add(-time.Hour))
	over.Enabled = false
	svc = NewService([]Schedule{over}, &fakeAutoHost{})
	name, on := "Renamed", true
	if s, err := svc.Update("o", Patch{Name: &name}); err != nil || s.Name != name || s.Enabled {
		t.Fatalf("%+v %v", s, err)
	}
	if _, err := svc.Update("o", Patch{Enabled: &on}); err == nil {
		t.Fatal("its time has passed")
	}
	if s, err := svc.Update("o", Patch{Timing: &Timing{Kind: KindOnce, At: soon}}); err != nil || !s.Enabled || s.NextRunAt != soon {
		t.Fatalf("%+v %v", s, err)
	}
}
