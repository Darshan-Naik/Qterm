package agentusage

import (
	"path/filepath"
	"sync/atomic"
	"testing"
)

type fakeLiveProvider struct {
	fills  *atomic.Int32
	limits *atomic.Int32
	tokens int64
}

func (fakeLiveProvider) IDs() []string { return []string{"fake-live"} }

func (p fakeLiveProvider) Fill(r *Report, _ AdapterRef) {
	p.fills.Add(1)
	r.Totals.TotalTokens = p.tokens
	r.Limits = &Limits{Windows: []Window{{Label: "Weekly", UsedPercent: 10}}, Source: "live"}
}

func (p fakeLiveProvider) Limits(AdapterRef) *Limits {
	p.limits.Add(1)
	return &Limits{Windows: []Window{{Label: "Weekly", UsedPercent: 42}}, Source: "live"}
}

func TestLiveRefreshFullThenLimitsOnly(t *testing.T) {
	fills, limits := &atomic.Int32{}, &atomic.Int32{}
	Register(fakeLiveProvider{fills: fills, limits: limits, tokens: 5})
	active := true
	path := filepath.Join(t.TempDir(), "usage-snapshot.json")
	l := NewLive(LiveHooks{
		Adapters: func() []AdapterRef {
			if !active {
				return nil
			}
			return []AdapterRef{{ID: "fake-live", Name: "Fake"}}
		},
		SnapshotPath: path,
	})

	snap := l.Refresh(RefreshOptions{})
	if len(snap.Reports) != 1 || fills.Load() != 1 || snap.Reports[0].FetchedAt == 0 {
		t.Fatalf("first refresh should scan once: %+v fills=%d", snap, fills.Load())
	}

	// A recent full scan means the next unspecified refresh reads limits only.
	snap = l.Refresh(RefreshOptions{})
	if fills.Load() != 1 || limits.Load() != 1 {
		t.Fatalf("second refresh should be limits only: fills=%d limits=%d", fills.Load(), limits.Load())
	}
	if got := snap.Reports[0].Limits.Windows[0].UsedPercent; got != 42 {
		t.Fatalf("limits not updated: %v", got)
	}

	// Fresh forces a full read.
	l.Refresh(RefreshOptions{Fresh: true})
	if fills.Load() != 2 {
		t.Fatalf("fresh refresh should scan: fills=%d", fills.Load())
	}

	l.writeSnapshot()
	reload := NewLive(LiveHooks{SnapshotPath: path})
	reload.loadSnapshot()
	if st := reload.State(); len(st.Reports) != 1 || st.UpdatedAt == 0 {
		t.Fatalf("snapshot did not round-trip: %+v", st)
	}

	// Switching the provider off drops its report.
	active = false
	if snap = l.Refresh(RefreshOptions{}); len(snap.Reports) != 0 {
		t.Fatalf("disabled provider should be pruned: %+v", snap.Reports)
	}
	l.Stop()
}

func TestLiveDropsEmptyNonCoreReports(t *testing.T) {
	Register(limitsProvider{ids: []string{"fake-empty"}, key: "fake-empty", fetch: func() *Limits { return nil }})
	l := NewLive(LiveHooks{Adapters: func() []AdapterRef { return []AdapterRef{{ID: "fake-empty"}} }})
	if snap := l.Refresh(RefreshOptions{}); len(snap.Reports) != 0 {
		t.Fatalf("a provider with nothing to show should not get a report: %+v", snap.Reports)
	}
}
