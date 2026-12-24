package update

import "time"

// Restarting into a downloaded update by itself, once the app has been left
// alone for a while. This decides how long it has been quiet and when to look
// for updates; what a restart would lose is the app's to say.

const (
	// QuietFor is how long nobody uses the app and no agent works before it
	// may restart.
	QuietFor = 30 * time.Minute

	// checkInUse and checkAway are how old the last look for an update may
	// get, with someone at the machine and without.
	checkInUse = time.Hour
	checkAway  = 4 * time.Hour
	// checkRetry spaces attempts that couldn't look at all.
	checkRetry = 5 * time.Minute
)

// Quiet follows how long the app has been left alone.
type Quiet struct{ since time.Time }

// NoteUse starts the count again.
func (q *Quiet) NoteUse(now time.Time) { q.since = now.Round(0) }

// Follow takes a look at the app. atWork: an agent is working. inFront: its
// window has the focus, so it was last used when the machine was, idle ago.
// Behind something else, it was last used when it was left.
func (q *Quiet) Follow(now time.Time, atWork, inFront bool, idle time.Duration) {
	now = now.Round(0)
	if atWork || q.since.IsZero() {
		q.since = now
		return
	}
	if used := now.Add(-idle); inFront && used.After(q.since) {
		q.since = used
	}
}

// Long reports whether it has been quiet for QuietFor.
func (q *Quiet) Long(now time.Time) bool {
	return !q.since.IsZero() && now.Round(0).Sub(q.since) >= QuietFor
}

// Checks says when the next look for an update is due. Times are wall-clock:
// a night asleep counts, so coming back to the machine looks right then.
type Checks struct{ last, failed time.Time }

// Done records a look at the releases, and whether it could be had.
func (c *Checks) Done(now time.Time, ok bool) {
	if ok {
		c.last, c.failed = now.Round(0), time.Time{}
		return
	}
	c.failed = now.Round(0)
}

// Due reports whether to look now. inUse: someone is at the machine.
func (c *Checks) Due(now time.Time, inUse bool) bool {
	now = now.Round(0)
	if !c.failed.IsZero() && now.Sub(c.failed) < checkRetry {
		return false
	}
	every := checkAway
	if inUse {
		every = checkInUse
	}
	return now.Sub(c.last) >= every
}
