package notch

import "testing"

func TestDisplays(t *testing.T) {
	tests := []struct {
		name   string
		screen Screen
		want   *Display
	}{
		{"laptop with a housing", laptop,
			&Display{ID: 1, Frame: laptop.Frame, Housing: Housing{Width: 186, Height: 32}, Center: 756}},
		{"off-centre ears", Screen{ID: 2, Frame: Rect{X: 100, W: 1000, H: 700}, SafeTop: 30, EarLeft: 380, EarRight: 420},
			&Display{ID: 2, Frame: Rect{X: 100, W: 1000, H: 700}, Housing: Housing{Width: 200, Height: 30}, Center: 580}},
		{"ears not reported", Screen{ID: 3, Frame: Rect{W: 1512, H: 982}, SafeTop: 32},
			&Display{ID: 3, Frame: Rect{W: 1512, H: 982}, Housing: Housing{Width: defaultHousingWidth, Height: 32}, Center: 756}},
		{"ears that make no sense", Screen{ID: 4, Frame: Rect{W: 1512, H: 982}, SafeTop: 32, EarLeft: 100, EarRight: 100},
			&Display{ID: 4, Frame: Rect{W: 1512, H: 982}, Housing: Housing{Width: defaultHousingWidth, Height: 32}, Center: 756}},
		{"external screen", Screen{ID: 5, Frame: Rect{X: 1512, Y: -200, W: 2560, H: 1440}}, nil},
		{"no size yet", Screen{ID: 6, SafeTop: 32}, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Displays([]Screen{tt.screen})
			if tt.want == nil {
				if len(got) != 0 {
					t.Fatalf("a screen without a housing gets no notch: %+v", got)
				}
				return
			}
			if len(got) != 1 || got[0] != *tt.want {
				t.Fatalf("got %+v, want %+v", got, *tt.want)
			}
		})
	}
	if got := Displays([]Screen{{ID: 5, Frame: Rect{W: 2560, H: 1440}}, laptop}); len(got) != 1 || got[0].ID != 1 {
		t.Fatalf("beside an external screen only the laptop's own has one: %+v", got)
	}
}

func TestPanelAndIsland(t *testing.T) {
	d := Displays([]Screen{{ID: 1, Frame: Rect{X: -1512, Y: 300, W: 1512, H: 982}, SafeTop: 32, EarLeft: 663, EarRight: 663}})[0]
	if got, want := d.PanelRect(), (Rect{X: -986, Y: 300, W: PanelWidth, H: PanelHeight}); got != want {
		t.Fatalf("panel %+v, want %+v", got, want)
	}
	if got, want := d.Island(Size{}, 4), (Rect{X: -853, Y: 300, W: 194, H: 36}); got != want {
		t.Fatalf("with nothing drawn it is the housing: %+v, want %+v", got, want)
	}
	if got, want := d.Island(Size{W: 392, H: 120}, 10), (Rect{X: -962, Y: 300, W: 412, H: 130}); got != want {
		t.Fatalf("island %+v, want %+v", got, want)
	}
	if !d.Island(Size{}, 0).Contains(Point{X: -756, Y: 300}) {
		t.Fatal("a pointer against the top edge is on it")
	}
	if got := (Size{W: 9999, H: -3}).clamp(); got != (Size{W: PanelWidth}) {
		t.Fatalf("clamp %+v", got)
	}
}
