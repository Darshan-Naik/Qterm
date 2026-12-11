package appext

// ActivityFromCallbacks returns agent activity via HostCallbacks.
// The App owns waiting/done/running session lists; this package does not import main.
func ActivityFromCallbacks(cb HostCallbacks) Activity {
	if cb == nil {
		return Activity{Input: []ActivityBucket{}, Done: []ActivityBucket{}, Running: []ActivityBucket{}}
	}
	a := cb.GetActivity()
	if a.Input == nil {
		a.Input = []ActivityBucket{}
	}
	if a.Done == nil {
		a.Done = []ActivityBucket{}
	}
	if a.Running == nil {
		a.Running = []ActivityBucket{}
	}
	return a
}
