package chat

import "testing"

func TestNearestEffort(t *testing.T) {
	for _, tc := range []struct {
		wanted string
		levels []string
		want   string
	}{
		{"high", []string{"low", "high"}, "high"},
		{"max", []string{"low", "high"}, "high"},
		{"medium", []string{"low", "high"}, "low"}, // as near: never the dearer
		{"high", []string{"default", "low"}, "low"},
		{"high", []string{"default"}, "default"},
		{"high", nil, ""},
	} {
		if got := NearestEffort(tc.wanted, tc.levels); got != tc.want {
			t.Errorf("%s of %v: %q, want %q", tc.wanted, tc.levels, got, tc.want)
		}
	}
}

func TestModeInForceNeverGivesMoreLeave(t *testing.T) {
	noAuto := &ModelInfo{ID: "m", NoAuto: true}
	for _, tc := range []struct {
		wanted string
		own    []string
		model  *ModelInfo
		want   string
	}{
		{ModeAuto, nil, nil, ModeAuto},
		{ModeAuto, nil, noAuto, ModeAcceptEdits},
		{ModeFullAccess, nil, noAuto, ModeFullAccess},
		{ModeFullAccess, []string{ModeAsk, ModePlan}, nil, ModeAsk},
		// Not down to plan, which would stop the work.
		{ModeAsk, []string{ModePlan, ModeAuto}, nil, ModeAuto},
		// One that never asks does that whatever it is told.
		{ModeAsk, []string{ModeFullAccess}, nil, ModeFullAccess},
	} {
		if got := ModeInForce(tc.wanted, tc.own, tc.model); got != tc.want {
			t.Errorf("%s with %v: %s, want %s", tc.wanted, tc.own, got, tc.want)
		}
	}
	for _, wanted := range ModeOrder {
		for _, model := range []*ModelInfo{nil, noAuto} {
			if got := ModeInForce(wanted, nil, model); ModeRank(got) > ModeRank(wanted) {
				t.Errorf("%s became %s", wanted, got)
			}
		}
	}
}

func TestWhatAModelLacksIsKeptForTheNext(t *testing.T) {
	m := NewManager(func(Event) {}, nil)
	m.SetEffort("s", "high")
	m.SetPermissionMode("s", ModeAuto)
	m.SetBoosts("s", Boosts{Speed: "fast", Ultracode: true})

	m.SetModel("s", "plain", []string{})
	mode, changed := m.FitMode("s", nil, &ModelInfo{NoAuto: true})
	if now := m.InForce("s"); now.Effort != "" || mode != ModeAcceptEdits || !changed || now.Mode != mode {
		t.Fatalf("in force: %+v", now)
	}
	if kept := m.Choices("s"); kept.Effort != "high" || kept.Mode != ModeAuto || kept.Boosts != (Boosts{Speed: "fast", Ultracode: true}) {
		t.Fatalf("chosen: %+v", kept)
	}
	if on := m.Boosts("s").On(&ModelInfo{Speeds: []ModelSpeed{{ID: "fast"}}}); on != (Boosts{Speed: "fast"}) {
		t.Fatalf("on: %+v", on)
	}

	m.SetModel("s", "deep", []string{"low", "medium"})
	mode, _ = m.FitMode("s", nil, &ModelInfo{})
	if now := m.InForce("s"); now.Effort != "medium" || mode != ModeAuto {
		t.Fatalf("back on one that has them: %+v", now)
	}
	// A mode the agent took by itself is what holds.
	m.FitMode("s", nil, &ModelInfo{NoAuto: true})
	m.ReportMeta("s", ModeAsk, "", "")
	if mode, _ = m.FitMode("s", nil, &ModelInfo{}); mode != ModeAsk {
		t.Fatalf("after its own change: %s", mode)
	}
}
