package control

import (
	"testing"
	"time"
)

func TestWaitForChange_Idle(t *testing.T) {
	alive := map[string]bool{"s": true}
	p := NewStatus(func(id string) bool { return alive[id] })
	p.Observe("s", "start", "")
	baseline := p.Snapshot("s")
	done := make(chan SessionStatus, 1)
	go func() {
		st, _ := p.WaitForChange("s", baseline, "idle", time.Second)
		done <- st
	}()
	time.Sleep(20 * time.Millisecond)
	p.Observe("s", "stop", "")
	select {
	case st := <-done:
		if st.Working {
			t.Fatalf("still working: %#v", st)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("timeout")
	}
}
