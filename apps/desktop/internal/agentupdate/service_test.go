package agentupdate

import (
	"sync/atomic"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
)

func noAdapters() []core.Adapter { return nil }

func TestFinishAppUpdateWaitsForWorkingAgents(t *testing.T) {
	var asked atomic.Int32
	s := newService(Host{
		ChecksOn: func() bool { return true },
		// Mid-turn for the first two looks.
		Working:  func() bool { return asked.Add(1) <= 2 },
		Adapters: noAdapters,
	}, fakeSys{})
	done := make(chan struct{})
	go func() { s.finishAppUpdate(0, time.Millisecond); close(done) }()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("never went ahead")
	}
	if n := asked.Load(); n != 3 {
		t.Fatalf("looked %d times, want 3", n)
	}
}

func TestFinishAppUpdateRespectsTheSwitch(t *testing.T) {
	s := newService(Host{
		ChecksOn: func() bool { return false },
		Working:  func() bool { t.Error("asked with checks off"); return false },
		Adapters: noAdapters,
	}, fakeSys{})
	s.finishAppUpdate(0, time.Millisecond)
}

func TestWaitUntilUsable(t *testing.T) {
	cases := []struct {
		name, method, run string
		updating, waits   bool
	}{
		{"nothing going on", MethodNpm, RunIdle, false, false},
		{"being replaced", MethodNpm, RunRunning, true, true},
		{"still queued", MethodNpm, RunQueued, true, false},
		{"updates itself beside the old one", MethodNative, RunRunning, true, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s := newService(Host{Adapters: noAdapters}, fakeSys{})
			s.snaps["x"] = Snapshot{InstallMethod: tc.method, Run: Run{Status: tc.run}}
			c := &call{done: make(chan struct{})}
			if tc.updating {
				s.updates["x"] = c
			}
			back := make(chan struct{})
			told := false
			go func() { s.WaitUntilUsable("x", func() { told = true }); close(back) }()
			select {
			case <-back:
				if tc.waits || told {
					t.Fatalf("waits %v, told %v", tc.waits, told)
				}
				return
			case <-time.After(100 * time.Millisecond):
				if !tc.waits {
					t.Fatal("waited")
				}
			}
			close(c.done)
			select {
			case <-back:
			case <-time.After(5 * time.Second):
				t.Fatal("still waiting after the update")
			}
		})
	}
}
