package agentusage

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
)

type fakeAgent struct {
	mu     sync.Mutex
	limits *Limits
	err    error
	asked  int
	scans  int
}

func (f *fakeAgent) set(l *Limits, err error) { f.mu.Lock(); f.limits, f.err = l, err; f.mu.Unlock() }

func (f *fakeAgent) source() Source {
	return Source{
		IDs: []string{"a"},
		Scan: func(r *Report, _ *Machine) {
			f.mu.Lock()
			f.scans++
			f.mu.Unlock()
			acc := newReportAccumulator()
			acc.add("m", 10, 0, 0, 0, 10, time.Now().UnixMilli())
			acc.flush(r)
		},
		Limits: func(context.Context, *Machine, AdapterRef) (*Limits, error) {
			f.mu.Lock()
			defer f.mu.Unlock()
			f.asked++
			return f.limits, f.err
		},
	}
}

func testService(t *testing.T, f *fakeAgent, agents *[]AdapterRef) *Service {
	t.Helper()
	s := NewService(Host{
		Agents: func() []AdapterRef { return *agents }, Visible: func() bool { return true },
		File: filepath.Join(t.TempDir(), "usage.json"),
	}, &Machine{Home: t.TempDir()})
	s.sources = []Source{f.source()}
	t.Cleanup(s.Stop)
	return s
}

func session(used float64) *Limits {
	return &Limits{Source: sourceLive, Windows: []Window{{Label: "Session", UsedPercent: used, Kind: KindSession}}}
}

func TestRefreshKeepsTheLastAnswer(t *testing.T) {
	f := &fakeAgent{}
	agents := []AdapterRef{{ID: "a", Name: "Agent A"}, {ID: "unknown"}}
	s := testService(t, f, &agents)
	steps := []struct {
		name   string
		limits *Limits
		err    error
		want   string
	}{
		{"first answer", session(10), nil, "Session 10 session"},
		{"offline", nil, errors.New("offline"), "Session 10 session"},
		{"newer answer", session(20), nil, "Session 20 session"},
		{"signed out", nil, nil, "none"},
	}
	for _, step := range steps {
		f.set(step.limits, step.err)
		s.askedAt["a"] = time.Time{}
		snap := s.Refresh(RefreshOptions{})
		if len(snap.Reports) != 1 || show(snap.Reports[0].Limits) != step.want || snap.Syncing {
			t.Fatalf("%s: %+v", step.name, snap)
		}
	}
	// Tokens are counted once until they are due, or asked for.
	if f.scans != 1 {
		t.Fatalf("scanned %d times", f.scans)
	}
	s.Refresh(RefreshOptions{AdapterID: "a", Fresh: true})
	if f.scans != 2 {
		t.Fatalf("scanned %d times", f.scans)
	}
}

func TestProvidersAreAskedNowAndThen(t *testing.T) {
	f := &fakeAgent{limits: session(10)}
	agents := []AdapterRef{{ID: "a"}}
	s := testService(t, f, &agents)
	s.sources[0].Every = 5 * time.Minute
	s.Refresh(RefreshOptions{})
	for age, want := range map[time.Duration]int{0: 0, 4 * time.Minute: 0, 6 * time.Minute: 1} {
		s.askedAt["a"], f.asked = time.Now().Add(-age), 0
		if snap := s.Refresh(RefreshOptions{}); f.asked != want || show(snap.Reports[0].Limits) != "Session 10 session" {
			t.Errorf("%v later: asked %d times, %+v", age, f.asked, snap)
		}
	}
	f.asked = 0
	s.Refresh(RefreshOptions{AdapterID: "a", Fresh: true})
	if f.asked != 1 {
		t.Fatal("an explicit ask always goes through")
	}
}

func TestAnAgentWithNothingToShow(t *testing.T) {
	agents := []AdapterRef{{ID: "a"}}
	for _, always := range []bool{false, true} {
		s := testService(t, &fakeAgent{}, &agents)
		s.sources = []Source{{IDs: []string{"a"}, Always: always}}
		if got := s.Refresh(RefreshOptions{}); (len(got.Reports) == 1) != always {
			t.Errorf("always %v: %+v", always, got.Reports)
		}
	}
}

func TestReadingSurvivesARestart(t *testing.T) {
	f := &fakeAgent{limits: session(42)}
	agents := []AdapterRef{{ID: "a", Name: "Agent A"}}
	s := testService(t, f, &agents)
	s.Refresh(RefreshOptions{})
	s.Stop()
	if _, err := os.Stat(s.host.File); err != nil {
		t.Fatal(err)
	}
	again := NewService(s.host, s.machine)
	defer again.Stop()
	if got := again.State(); len(got.Reports) != 1 || got.Reports[0].Name != "Agent A" || show(got.Reports[0].Limits) != "Session 42 session" {
		t.Fatalf("%+v", got)
	}
}

func TestAgentsNoLongerInUseAreDropped(t *testing.T) {
	f := &fakeAgent{limits: session(1)}
	agents := []AdapterRef{{ID: "a"}}
	s := testService(t, f, &agents)
	s.Refresh(RefreshOptions{})
	agents = nil
	s.AgentsChanged()
	if got := s.State(); len(got.Reports) != 0 {
		t.Fatalf("%+v", got)
	}
}

func TestRefreshesShareOneRead(t *testing.T) {
	release := make(chan struct{})
	f := &fakeAgent{}
	src := f.source()
	started := make(chan struct{}, 10)
	src.Limits = func(ctx context.Context, _ *Machine, _ AdapterRef) (*Limits, error) {
		started <- struct{}{}
		select {
		case <-release:
		case <-ctx.Done():
		}
		return session(1), nil
	}
	agents := []AdapterRef{{ID: "a"}}
	s := testService(t, f, &agents)
	s.sources = []Source{src}
	var wg sync.WaitGroup
	for range 5 {
		wg.Add(1)
		go func() { defer wg.Done(); s.Refresh(RefreshOptions{AdapterID: "a"}) }()
	}
	<-started
	if got := s.State(); !got.Syncing || got.SyncingIDs[0] != "a" {
		t.Fatalf("%+v", got)
	}
	time.Sleep(20 * time.Millisecond)
	close(release)
	wg.Wait()
	if len(started) != 0 {
		t.Fatalf("%d extra reads", len(started))
	}
}

func TestStopDoesNotWaitForSlowReads(t *testing.T) {
	f := &fakeAgent{}
	src := f.source()
	src.Limits = func(ctx context.Context, _ *Machine, _ AdapterRef) (*Limits, error) {
		<-ctx.Done()
		return nil, ctx.Err()
	}
	agents := []AdapterRef{{ID: "a"}}
	s := testService(t, f, &agents)
	s.sources = []Source{src}
	s.Start()
	s.background("a", false)
	begin := time.Now()
	s.Stop()
	if took := time.Since(begin); took > 5*time.Second {
		t.Fatalf("took %v", took)
	}
}

func TestEachAccountHasItsOwnLimits(t *testing.T) {
	used := map[string]float64{"": 10, "work": 90}
	src := Source{IDs: []string{"a"}, Always: true, Limits: func(_ context.Context, m *Machine, _ AdapterRef) (*Limits, error) {
		return session(used[m.Account.Set["ACCOUNT"]]), nil
	}}
	on := func(id string) core.EnvChange { return core.EnvChange{Set: map[string]string{"ACCOUNT": id}} }
	agents := []AdapterRef{{ID: "a", Others: []AccountRef{{ID: "work", Env: on("work")}}}}
	s := testService(t, &fakeAgent{}, &agents)
	s.sources = []Source{src}
	snap := s.Refresh(RefreshOptions{})
	if show(snap.Reports[0].Limits) != "Session 10 session" || len(snap.Accounts) != 1 || show(snap.Accounts[0].Limits) != "Session 90 session" {
		t.Fatalf("%+v", snap)
	}
	// Another is in use now: its limits are the agent's, and never the last one's.
	agents[0] = AdapterRef{ID: "a", Account: "work", Env: on("work"), Others: []AccountRef{{}}}
	snap = s.Refresh(RefreshOptions{})
	if r := snap.Reports[0]; r.AccountID != "work" || show(r.Limits) != "Session 90 session" || len(snap.Accounts) != 1 || snap.Accounts[0].AccountID != "" {
		t.Fatalf("%+v", snap)
	}
	// Removed, nothing is left of it.
	agents[0] = AdapterRef{ID: "a"}
	if snap = s.Refresh(RefreshOptions{}); snap.Reports[0].AccountID != "" || len(snap.Accounts) != 0 {
		t.Fatalf("%+v", snap)
	}
}
