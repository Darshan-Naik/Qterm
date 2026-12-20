package notch

import (
	"testing"
	"time"
)

func TestScreenFromNotched(t *testing.T) {
	s := screenFrom(rawScreen{id: 1, frame: Rect{W: 1512, H: 982}, safeTop: 32, leftAux: 660, rightAux: 660, topInset: 37})
	if !s.HasNotch || s.NotchHeight != 32 || s.NotchWidth != 192 || s.MenuBarHeight != 37 {
		t.Fatalf("got %+v", s)
	}
}

func TestScreenFromPlain(t *testing.T) {
	s := screenFrom(rawScreen{id: 2, frame: Rect{W: 2560, H: 1440}})
	if s.HasNotch || s.NotchWidth != 0 || s.MenuBarHeight != DefaultMenuBarHeight {
		t.Fatalf("got %+v", s)
	}
}

func TestNotchWidthFallback(t *testing.T) {
	if w := notchWidth(1512, 0, 0); w != FallbackNotchWidth {
		t.Fatalf("missing side areas: %v", w)
	}
	if w := notchWidth(1512, 100, 100); w != FallbackNotchWidth {
		t.Fatalf("implausible width: %v", w)
	}
}

func TestInferKind(t *testing.T) {
	cases := []struct {
		title   string
		actions []string
		reply   bool
		want    Kind
	}{
		{"Build", []string{"Allow", "Deny"}, false, KindApproval},
		{"api needs your approval", nil, false, KindApproval},
		{"api needs input", nil, false, KindInput},
		{"api", nil, true, KindInput},
		{"Deploy failed", nil, false, KindError},
		{"api finished", nil, false, KindDone},
		{"Hello", nil, false, KindInfo},
	}
	for _, c := range cases {
		if got := InferKind(c.title, c.actions, c.reply); got != c.want {
			t.Errorf("%q: got %s want %s", c.title, got, c.want)
		}
	}
}

func TestDurationAndTone(t *testing.T) {
	if Duration(KindApproval) <= Duration(KindDone) {
		t.Fatal("approvals stay longer than completions")
	}
	if Duration(KindInfo) != 6*time.Second {
		t.Fatal("info default")
	}
	if ActionTone("Allow") != TonePrimary || ActionTone("deny") != ToneDanger || ActionTone("Open") != ToneNeutral {
		t.Fatal("tones")
	}
}

func TestIslandBox(t *testing.T) {
	s := Screen{Frame: Rect{W: 1512}, HasNotch: true, NotchWidth: 192, NotchHeight: 32}
	win := WindowRect(s, 460, 360)
	if win.X != 526 || win.Y != 0 {
		t.Fatalf("window rect %+v", win)
	}
	dormant := IslandBox(win, s, Footprint{}, 4)
	if !dormant.Contains(756, 10) || dormant.Contains(756, 60) || dormant.Contains(600, 10) {
		t.Fatalf("dormant box %+v", dormant)
	}
	open := IslandBox(win, s, Footprint{Width: 412, Height: 200}, 16)
	if !open.Contains(756, 210) || open.Contains(756, 230) || !open.Contains(560, 50) {
		t.Fatalf("open box %+v", open)
	}
}
