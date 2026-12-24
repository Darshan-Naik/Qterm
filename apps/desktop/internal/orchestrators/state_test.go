package orchestrators

import (
	"slices"
	"testing"

	"qterm/internal/config"
)

func TestAfterTurn(t *testing.T) {
	cases := []struct {
		name                    string
		state                   string
		working, failed, atGate bool
		want                    string
	}{
		{"starts work", MemberActive, true, false, false, MemberActive},
		{"help arrived", MemberBlocked, true, false, false, MemberActive},
		{"stopped while blocked", MemberBlocked, false, false, false, MemberBlocked},
		{"held at a gate", MemberBlocked, true, false, true, MemberBlocked},
		{"turn failed", MemberActive, false, true, false, MemberBlocked},
		{"done stays done", MemberDone, true, false, false, MemberDone},
		{"released stays released", MemberDismissed, false, true, false, MemberDismissed},
	}
	for _, c := range cases {
		if got := AfterTurn(c.state, c.working, c.failed, c.atGate); got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
}

func TestPauseAtLaunch(t *testing.T) {
	cfg := config.AppConfig{Orchestrators: []config.OrchestratorMeta{
		{ID: "a", Status: StatusActive},
		{ID: "b", Status: StatusAwaitingApproval},
		{ID: "c", Status: StatusDone},
		{ID: "d", Status: StatusPaused},
	}}
	if got := PauseAtLaunch(&cfg); !slices.Equal(got, []string{"a"}) {
		t.Fatalf("paused %v", got)
	}
	if cfg.Orchestrators[0].Status != StatusPaused || cfg.Orchestrators[1].Status != StatusAwaitingApproval || cfg.Orchestrators[2].Status != StatusDone {
		t.Fatalf("orchestrators %#v", cfg.Orchestrators)
	}
}
