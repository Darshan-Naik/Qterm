package update

import (
	"testing"
	"time"
)

func TestQuiet(t *testing.T) {
	start := time.Unix(1_700_000_000, 0)
	at := func(m int) time.Time { return start.Add(time.Duration(m) * time.Minute) }
	t.Run("behind another app, from when it was left", func(t *testing.T) {
		var q Quiet
		q.NoteUse(start)
		q.Follow(at(29), false, false, 0)
		if q.Long(at(29)) || !q.Long(at(30)) {
			t.Fatal("wrong count")
		}
	})
	t.Run("in front, from the last touch", func(t *testing.T) {
		var q Quiet
		q.NoteUse(start)
		q.Follow(at(40), false, true, 10*time.Minute)
		if q.Long(at(40)) || !q.Long(at(60)) {
			t.Fatal("wrong count")
		}
	})
	t.Run("an agent at work starts it again", func(t *testing.T) {
		var q Quiet
		q.NoteUse(start)
		q.Follow(at(45), true, false, 0)
		if q.Long(at(74)) || !q.Long(at(75)) {
			t.Fatal("wrong count")
		}
	})
	t.Run("nothing seen yet is not quiet", func(t *testing.T) {
		var q Quiet
		if q.Long(start) {
			t.Fatal("quiet before it began")
		}
	})
}

func TestChecks(t *testing.T) {
	now := time.Unix(1_700_000_000, 0)
	var c Checks
	if !c.Due(now, false) {
		t.Fatal("the first look is due")
	}
	c.Done(now, true)
	for _, tc := range []struct {
		after time.Duration
		inUse bool
		want  bool
	}{
		{59 * time.Minute, true, false}, {time.Hour, true, true},
		{time.Hour, false, false}, {4 * time.Hour, false, true},
		{8 * time.Hour, true, true}, // back after a night away
	} {
		if got := c.Due(now.Add(tc.after), tc.inUse); got != tc.want {
			t.Errorf("after %v, in use %v: %v", tc.after, tc.inUse, got)
		}
	}
	later := now.Add(2 * time.Hour)
	c.Done(later, false)
	if c.Due(later.Add(time.Minute), true) || !c.Due(later.Add(6*time.Minute), true) {
		t.Error("a look that couldn't be had is tried again soon, not at once")
	}
}
