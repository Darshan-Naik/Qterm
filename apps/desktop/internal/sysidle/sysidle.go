// Package sysidle says how long the machine has gone without anyone touching
// it.
package sysidle

import "time"

// Away is how long the machine goes untouched before nobody counts as being
// at it.
const Away = 5 * time.Minute

// Idle is how long since the last key press, click or scroll, in any app. ok
// is false where it can't be told, which callers treat as in use.
func Idle() (d time.Duration, ok bool) { return idle() }

// Locked reports whether the screen is locked.
func Locked() bool { return locked() }
