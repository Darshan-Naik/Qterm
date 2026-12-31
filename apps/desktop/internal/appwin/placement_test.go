package appwin

import (
	"os"
	"path/filepath"
	"testing"
)

func TestPlacementRoundTrip(t *testing.T) {
	dir := t.TempDir()
	if LoadPlacement(dir).Known() {
		t.Fatal("a first launch has no place")
	}
	want := Placement{Bounds: Rect{X: -900, Y: 40, Width: 1200, Height: 800}, FullScreen: true}
	SavePlacement(dir, want)
	if got := LoadPlacement(dir); got != want {
		t.Fatalf("got %+v", got)
	}
	_ = os.WriteFile(filepath.Join(dir, placementFile), []byte(`{"bounds":{"width":-1}}`), 0o644)
	if LoadPlacement(dir).Known() {
		t.Fatal("nonsense was believed")
	}
}

func TestFit(t *testing.T) {
	primary := Rect{X: 0, Y: 25, Width: 1440, Height: 875}
	left := Rect{X: -1920, Y: 0, Width: 1920, Height: 1080}
	cases := []struct {
		name  string
		was   Rect
		areas []Rect
		want  Rect
	}{
		{"same place", Rect{100, 100, 1000, 700}, []Rect{primary}, Rect{100, 100, 1000, 700}},
		{"on the second screen", Rect{-1800, 50, 1000, 700}, []Rect{primary, left}, Rect{-1800, 50, 1000, 700}},
		{"hanging over an edge", Rect{1300, 100, 1000, 700}, []Rect{primary}, Rect{440, 100, 1000, 700}},
		{"its screen is gone", Rect{-1800, 50, 1000, 700}, []Rect{primary}, Rect{220, 112, 1000, 700}},
		{"and it was larger than what is left", Rect{-1900, 0, 1900, 1080}, []Rect{primary}, Rect{0, 25, 1440, 875}},
		{"saved on a larger screen", Rect{100, 80, 2000, 1200}, []Rect{primary}, Rect{0, 25, 1440, 875}},
		{"half a screen", Rect{720, 25, 720, 875}, []Rect{primary}, Rect{720, 25, 720, 875}},
		{"across two screens", Rect{-900, 100, 1200, 700}, []Rect{primary, left}, Rect{-1200, 100, 1200, 700}},
		{"title bar above the screen", Rect{100, -400, 1000, 700}, []Rect{primary}, Rect{220, 112, 1000, 700}},
		{"screens unknown", Rect{-1800, 50, 1000, 700}, nil, Rect{-1800, 50, 1000, 700}},
	}
	for _, tc := range cases {
		if got := tc.was.Fit(tc.areas); got != tc.want {
			t.Errorf("%s: got %+v want %+v", tc.name, got, tc.want)
		}
	}
}
