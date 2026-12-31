package agentusage

import (
	"sync"
	"time"
)

// freshenWithin is how long whoever asks is kept waiting for a newer reading:
// some agents are slow to say.
const freshenWithin = 5 * time.Second

// LimitsOf is an agent's plan limits as last read, and when (unix
// milliseconds). A window that has reset since says nothing about now, and is
// left out. None when the agent reports none.
func (s *Service) LimitsOf(id string) ([]Window, int64) {
	s.mu.Lock()
	report := s.reports[id]
	s.mu.Unlock()
	return current(report.Limits, time.Now()), report.FetchedAt
}

func current(limits *Limits, now time.Time) []Window {
	if limits == nil {
		return nil
	}
	var out []Window
	for _, w := range limits.Windows {
		if w.ResetsAtMs == 0 || w.ResetsAtMs > now.UnixMilli() {
			out = append(out, w)
		}
	}
	return out
}

// FreshenLimits brings limits read a while ago up to date before an agent is
// told of them: nothing is polled while the window is hidden, which is when
// agents work alone.
func (s *Service) FreshenLimits() {
	s.mu.Lock()
	var stale []string
	for id, r := range s.reports {
		if r.Limits != nil && time.Since(time.UnixMilli(r.FetchedAt)) >= focusStale {
			stale = append(stale, id)
		}
	}
	s.mu.Unlock()
	if len(stale) == 0 {
		return
	}
	done := make(chan struct{})
	go func() {
		defer close(done)
		var wg sync.WaitGroup
		for _, id := range stale {
			wg.Add(1)
			go func() {
				defer wg.Done()
				s.Refresh(RefreshOptions{AdapterID: id})
			}()
		}
		wg.Wait()
	}()
	select {
	case <-done:
	case <-time.After(freshenWithin):
	}
}
