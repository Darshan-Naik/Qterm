package sysperm

import "testing"

func TestAPermissionIsAskedForInOnePlaceAtATime(t *testing.T) {
	for _, tc := range []struct {
		state State
		asked bool
		want  step
	}{
		{Unset, false, bySystem},
		// The dialog was closed, or led there already.
		{Unset, true, inSettings},
		{Denied, true, inSettings},
		// What couldn't be cleared can't be asked for again.
		{Denied, false, inSettings},
	} {
		if got := nextStep(tc.state, tc.asked); got != tc.want {
			t.Errorf("%s, asked %v: %v", tc.state, tc.asked, got)
		}
	}
}
