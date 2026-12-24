package automations

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"
)

type fakeAutoHost struct {
	mu           sync.Mutex
	busy         bool
	alive        bool
	startErr     error
	deliverErr   error
	waitReply    string
	waitErr      error
	waitBlock    chan struct{}
	waitStarted  chan struct{}
	interrupted  []string
	retired      []string
	started      int
	persisted    []Automation
	changedCount int
	choices      []ChatChoices
}

func (f *fakeAutoHost) ApplyChoices(_ string, c ChatChoices) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.choices = append(f.choices, c)
}

func (f *fakeAutoHost) IsBusy(string) bool { f.mu.Lock(); defer f.mu.Unlock(); return f.busy }
func (f *fakeAutoHost) OpenSession(string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.alive
}
func (f *fakeAutoHost) RetireSession(sid string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.retired = append(f.retired, sid)
}
func (f *fakeAutoHost) StartSession(a Automation) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.startErr != nil {
		return "", f.startErr
	}
	f.alive = true
	f.started++
	return "sess-" + a.ID, nil
}
func (f *fakeAutoHost) Deliver(string, string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.deliverErr
}
func (f *fakeAutoHost) WaitTurn(ctx context.Context, _ string, _ time.Time, _ time.Duration) (string, error) {
	f.mu.Lock()
	started := f.waitStarted
	block := f.waitBlock
	reply := f.waitReply
	werr := f.waitErr
	f.mu.Unlock()
	if started != nil {
		select {
		case started <- struct{}{}:
		default:
		}
	}
	if block != nil {
		select {
		case <-block:
		case <-ctx.Done():
			return "", ctx.Err()
		}
	}
	return reply, werr
}
func (f *fakeAutoHost) Interrupt(sid string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.interrupted = append(f.interrupted, sid)
	return nil
}
func (f *fakeAutoHost) Persist(list []Automation) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.persisted = list
}
func (f *fakeAutoHost) EmitChanged() {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.changedCount++
}

func waitUntil(t *testing.T, fn func() bool) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if fn() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("timed out waiting for condition")
}

func TestServiceReconcilesStaleRunningOnStartup(t *testing.T) {
	host := &fakeAutoHost{}
	svc := NewService([]Automation{{
		ID: "a1", ProjectID: "p1", Name: "Nightly", Prompt: "Check",
		Schedule: Schedule{Kind: "interval", EveryMinutes: 60},
		Runs:     []Run{{ID: "r1", Status: StatusRunning, StartedAt: 1000}},
	}}, host)
	got, ok := svc.Get("a1")
	if !ok || len(got.Runs) != 1 || got.Runs[0].Status != StatusFailed || got.Runs[0].Error == "" {
		t.Fatalf("expected reconciled failed run, got %+v", got.Runs)
	}
}

func TestServiceManualRun(t *testing.T) {
	host := &fakeAutoHost{waitReply: "# Summary\nAll green."}
	svc := NewService(nil, host)
	a, err := svc.Create(Input{
		ProjectID: "p1", Name: "Check CI", Prompt: "Check builds",
		Schedule: Schedule{Kind: "interval", EveryMinutes: 30},
		Notify:   NotifyAlways,
	}, "user")
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.RunNow(a.ID); err != nil {
		t.Fatal(err)
	}
	waitUntil(t, func() bool {
		cur, _ := svc.Get(a.ID)
		return len(cur.Runs) == 1 && cur.Runs[0].Status == StatusCompleted
	})
	cur, _ := svc.Get(a.ID)
	if cur.RunCount != 1 || cur.Runs[0].Summary != "Summary" || cur.Runs[0].Trigger != TriggerManual {
		t.Fatalf("unexpected completed run: %+v", cur)
	}
}

func TestServiceCancelRun(t *testing.T) {
	host := &fakeAutoHost{
		waitBlock:   make(chan struct{}),
		waitStarted: make(chan struct{}, 1),
	}
	svc := NewService(nil, host)
	a, err := svc.Create(Input{
		ProjectID: "p1", Name: "Long scan", Prompt: "Scan repo",
		Schedule: Schedule{Kind: "interval", EveryMinutes: 60},
	}, "user")
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.RunNow(a.ID); err != nil {
		t.Fatal(err)
	}
	<-host.waitStarted

	// Duplicate RunNow while running is refused.
	if err := svc.RunNow(a.ID); err == nil {
		t.Fatal("expected refusal for overlapping run")
	}

	if err := svc.CancelRun(a.ID); err != nil {
		t.Fatalf("CancelRun: %v", err)
	}
	waitUntil(t, func() bool {
		return !svc.IsRunning(a.ID)
	})
	cur, _ := svc.Get(a.ID)
	if len(cur.Runs) != 1 || cur.Runs[0].Status != StatusCancelled || cur.Runs[0].Error != "" {
		t.Fatalf("expected cancelled run, got %+v", cur.Runs)
	}
	host.mu.Lock()
	interrupted := len(host.interrupted)
	host.mu.Unlock()
	if interrupted != 1 {
		t.Fatalf("expected host.Interrupt called once, got %d", interrupted)
	}
}

func TestServiceTickMissedBusyExpiryAndErrors(t *testing.T) {
	now := time.Now()
	expired := now.Add(-time.Minute).UnixMilli()
	host := &fakeAutoHost{alive: true, busy: true}
	svc := NewService([]Automation{
		{
			ID: "missed", ProjectID: "p1", Name: "Missed Cron", Prompt: "p",
			Schedule: Schedule{Kind: "cron", Expr: "0 9 * * *"}, Enabled: true,
			NextRunAt: now.Add(-2 * time.Hour).UnixMilli(),
		},
		{
			ID: "busy", ProjectID: "p1", Name: "Busy Interval", Prompt: "p",
			Schedule: Schedule{Kind: "interval", EveryMinutes: 10}, SessionMode: SessionSame,
			SessionID: "s1", Enabled: true, NextRunAt: now.Add(-time.Minute).UnixMilli(),
		},
		{
			ID: "exp", ProjectID: "p1", Name: "Expired", Prompt: "p",
			Schedule: Schedule{Kind: "interval", EveryMinutes: 10}, Enabled: true,
			ExpiresAt: &expired, NextRunAt: now.Add(-time.Minute).UnixMilli(),
		},
	}, host)

	svc.tickAt(now)

	missed, _ := svc.Get("missed")
	if len(missed.Runs) != 1 || missed.Runs[0].Status != StatusMissed || missed.RunCount != 0 {
		t.Fatalf("missed run: %+v", missed)
	}
	exp, _ := svc.Get("exp")
	if exp.Enabled {
		t.Fatal("expected expired automation to auto-pause")
	}
	waitUntil(t, func() bool {
		b, _ := svc.Get("busy")
		return len(b.Runs) == 1 && b.Runs[0].Status == StatusSkippedBusy
	})

	// Clean error reporting on delivery failure.
	errHost := &fakeAutoHost{deliverErr: errors.New("agent offline")}
	errSvc := NewService(nil, errHost)
	a, err := errSvc.Create(Input{
		ProjectID: "p1", Name: "Fail test", Prompt: "Check",
		Schedule: Schedule{Kind: "interval", EveryMinutes: 15},
	}, "user")
	if err != nil {
		t.Fatal(err)
	}
	if err := errSvc.RunNow(a.ID); err != nil {
		t.Fatal(err)
	}
	waitUntil(t, func() bool {
		cur, _ := errSvc.Get(a.ID)
		return len(cur.Runs) == 1 && cur.Runs[0].Status == StatusFailed
	})
	cur, _ := errSvc.Get(a.ID)
	if cur.Runs[0].Error != "agent offline" {
		t.Fatalf("expected clean error message, got %+v", cur.Runs[0])
	}
}

func TestServiceAppliesChatChoicesPerRun(t *testing.T) {
	host := &fakeAutoHost{waitReply: "ok"}
	svc := NewService(nil, host)
	a, err := svc.Create(Input{
		ProjectID: "p1", Name: "Review", Prompt: "Review PRs",
		Schedule: Schedule{Kind: "interval", EveryMinutes: 30},
		Chat:     &ChatChoices{Model: " opus ", Effort: "high", PermissionMode: "plan"},
	}, "user")
	if err != nil {
		t.Fatal(err)
	}
	if a.Chat == nil || a.Chat.Model != "opus" {
		t.Fatalf("chat not stored: %+v", a.Chat)
	}
	if err := svc.RunNow(a.ID); err != nil {
		t.Fatal(err)
	}
	waitUntil(t, func() bool {
		host.mu.Lock()
		defer host.mu.Unlock()
		return len(host.choices) == 1
	})
	host.mu.Lock()
	got := host.choices[0]
	host.mu.Unlock()
	if got.Model != "opus" || got.Effort != "high" || got.PermissionMode != "plan" {
		t.Fatalf("choices %+v", got)
	}
	cleared, _ := svc.Update(a.ID, Patch{Chat: &ChatChoices{}})
	if cleared.Chat != nil {
		t.Fatal("empty choices clear")
	}
}

func TestServiceArchivePauses(t *testing.T) {
	svc := NewService(nil, &fakeAutoHost{})
	a, _ := svc.Create(Input{
		ProjectID: "p1", Name: "x", Prompt: "y", Schedule: Schedule{Kind: "interval", EveryMinutes: 30},
	}, "user")
	yes, no := true, false
	got, _ := svc.Update(a.ID, Patch{Archived: &yes})
	if got.ArchivedAt == 0 || got.Enabled {
		t.Fatalf("archive should pause: %+v", got)
	}
	if got, _ = svc.Update(a.ID, Patch{Enabled: &yes}); got.Enabled {
		t.Fatal("can't run from the archive")
	}
	if got, _ = svc.Update(a.ID, Patch{Archived: &no}); got.ArchivedAt != 0 || got.Enabled {
		t.Fatalf("restore keeps it paused: %+v", got)
	}
}

func TestServiceManualRunRefusedWhileBusy(t *testing.T) {
	host := &fakeAutoHost{alive: true, busy: true}
	svc := NewService(nil, host)
	a, _ := svc.Create(Input{
		ProjectID: "p1", Name: "x", Prompt: "y", SessionID: "s1",
		Schedule: Schedule{Kind: "interval", EveryMinutes: 30},
	}, "user")
	if err := svc.RunNow(a.ID); err == nil {
		t.Fatal("a busy session can't take a manual run")
	}
	if cur, _ := svc.Get(a.ID); len(cur.Runs) != 0 || svc.IsRunning(a.ID) {
		t.Fatalf("a run that never started isn't history: %+v", cur)
	}
}

func TestServiceFreshRunRetiresTheLastSession(t *testing.T) {
	host := &fakeAutoHost{waitReply: "ok"}
	svc := NewService(nil, host)
	a, _ := svc.Create(Input{
		ProjectID: "p1", Name: "x", Prompt: "y", SessionMode: SessionFresh,
		Schedule: Schedule{Kind: "interval", EveryMinutes: 30},
	}, "user")
	for i := 0; i < 2; i++ {
		if err := svc.RunNow(a.ID); err != nil {
			t.Fatal(err)
		}
		waitUntil(t, func() bool { return !svc.IsRunning(a.ID) })
	}
	host.mu.Lock()
	defer host.mu.Unlock()
	if host.started != 2 || len(host.retired) != 1 {
		t.Fatalf("started %d, retired %v", host.started, host.retired)
	}
}

func TestServiceWaitingAndQuietRuns(t *testing.T) {
	host := &fakeAutoHost{waitBlock: make(chan struct{}), waitStarted: make(chan struct{}, 1)}
	svc := NewService(nil, host)
	a, _ := svc.Create(Input{
		ProjectID: "p1", Name: "x", Prompt: "y", Notify: NotifyOnAlert,
		Schedule: Schedule{Kind: "interval", EveryMinutes: 30},
	}, "user")
	if err := svc.RunNow(a.ID); err != nil {
		t.Fatal(err)
	}
	<-host.waitStarted
	sid := "sess-" + a.ID
	if !svc.QuietRunIn(sid) || svc.QuietRunIn("other") {
		t.Fatal("a run that only alerts isn't announced")
	}
	status := func() string { cur, _ := svc.Get(a.ID); return cur.Runs[0].Status }
	svc.NoteWaiting(sid, true)
	if got := status(); got != StatusWaiting {
		t.Fatalf("status %s", got)
	}
	svc.NoteWaiting(sid, false)
	if got := status(); got != StatusRunning {
		t.Fatalf("status %s", got)
	}
	close(host.waitBlock)
	waitUntil(t, func() bool { return !svc.IsRunning(a.ID) })
	if svc.QuietRunIn(sid) {
		t.Fatal("the run is over")
	}
}

func TestServiceMissedSlotsReadAsOne(t *testing.T) {
	now := time.Now()
	svc := NewService([]Automation{{
		ID: "m", ProjectID: "p1", Name: "x", Prompt: "p", Enabled: true,
		Schedule:  Schedule{Kind: "cron", Expr: "0 9 * * *"},
		NextRunAt: now.Add(-2 * time.Hour).UnixMilli(),
		Runs:      []Run{{ID: "old", Status: StatusMissed}, {ID: "ok", Status: StatusCompleted}},
	}}, &fakeAutoHost{})
	svc.tickAt(now)
	m, _ := svc.Get("m")
	if len(m.Runs) != 2 || m.Runs[0].ID == "old" || m.Runs[1].ID != "ok" {
		t.Fatalf("runs %+v", m.Runs)
	}
}

func TestServiceStopsABrokenSchedule(t *testing.T) {
	now := time.Now()
	svc := NewService([]Automation{{
		ID: "b", ProjectID: "p1", Name: "x", Prompt: "p", Enabled: true,
		Schedule: Schedule{Kind: "cron", Expr: "nope"}, NextRunAt: now.Add(-time.Minute).UnixMilli(),
	}}, &fakeAutoHost{})
	svc.tickAt(now)
	b, _ := svc.Get("b")
	if b.Enabled || len(b.Runs) != 1 || b.Runs[0].Status != StatusFailed {
		t.Fatalf("got %+v", b)
	}
}

func TestServiceResumePastExpiry(t *testing.T) {
	past := time.Now().Add(-time.Hour).UnixMilli()
	svc := NewService([]Automation{{
		ID: "e", ProjectID: "p1", Name: "x", Prompt: "p", ExpiresAt: &past,
		Schedule: Schedule{Kind: "interval", EveryMinutes: 5},
	}}, &fakeAutoHost{})
	on := true
	got, err := svc.Update("e", Patch{Enabled: &on})
	if err != nil || !got.Enabled || got.ExpiresAt != nil {
		t.Fatalf("got %+v %v", got, err)
	}
}

func TestServiceRefusedPatchChangesNothing(t *testing.T) {
	svc := NewService([]Automation{{ID: "e", Name: "Old", Prompt: "p", Schedule: Schedule{Kind: "interval", EveryMinutes: 5}}}, &fakeAutoHost{})
	name, prompt := "New", " "
	if _, err := svc.Update("e", Patch{Name: &name, Prompt: &prompt}); err == nil {
		t.Fatal("expected a refusal")
	}
	if got, _ := svc.Get("e"); got.Name != "Old" {
		t.Fatalf("name %q", got.Name)
	}
}

func TestServiceHoldsAfterWake(t *testing.T) {
	svc := NewService(nil, &fakeAutoHost{})
	svc.settledAt = time.Time{}
	start := time.Now()
	if svc.wokeUp(start) || svc.wokeUp(start.Add(tickMS)) {
		t.Fatal("ordinary ticks are not a wake")
	}
	woke := start.Add(time.Hour)
	if !svc.wokeUp(woke) || !svc.settledAt.After(woke) {
		t.Fatal("a gap in the ticks is a wake")
	}
}
