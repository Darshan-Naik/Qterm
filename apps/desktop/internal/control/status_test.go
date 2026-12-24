package control

import "testing"

func TestStatusReached(t *testing.T) {
	base := SessionStatus{Alive: true, Working: true, LastEventAt: 1}
	cases := []struct {
		until string
		cur   SessionStatus
		want  bool
	}{
		{"idle", SessionStatus{Alive: true}, true},
		{"idle", SessionStatus{Alive: true, AwaitingInput: true}, false},
		{"idle", base, false},
		{"idle", SessionStatus{}, false},
		{"awaiting", SessionStatus{Alive: true, AwaitingInput: true}, true},
		{"working", base, true},
		{"dead", SessionStatus{}, true},
		{"", base, false},
		{"", SessionStatus{Alive: true, Working: true, LastEventAt: 2}, true},
	}
	for _, tc := range cases {
		if got := StatusReached(tc.cur, base, tc.until); got != tc.want {
			t.Errorf("until %q on %+v: got %v", tc.until, tc.cur, got)
		}
	}
}
