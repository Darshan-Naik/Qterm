package appwin

import (
	"encoding/json"
	"os"
	"path/filepath"
)

// Where the app's window was, so it opens there again. In a file of its own
// rather than the config: dragging a window around is nobody else's news.

const (
	placementFile = "window.json"
	// minVisible is how much of the window has to land on a screen for its old
	// place to be used. Less, and it couldn't be dragged back by its title bar.
	minVisible = 120
	titleBar   = 40
)

// Rect is a place on the desktop: points, Y down, from the primary screen's
// top left.
type Rect struct {
	X      int `json:"x"`
	Y      int `json:"y"`
	Width  int `json:"width"`
	Height int `json:"height"`
}

func (r Rect) empty() bool { return r.Width <= 0 || r.Height <= 0 }

// Placement is the window's place, and whether it was full screen. The place
// is the one it had before full screen, which isn't somewhere to come back to.
type Placement struct {
	Bounds     Rect `json:"bounds"`
	FullScreen bool `json:"fullScreen,omitempty"`
}

// Known reports whether there is a place to go back to.
func (p Placement) Known() bool { return !p.Bounds.empty() }

// LoadPlacement reads the last place; the zero Placement when there is none.
func LoadPlacement(dir string) Placement {
	data, err := os.ReadFile(filepath.Join(dir, placementFile))
	if err != nil {
		return Placement{}
	}
	var p Placement
	if json.Unmarshal(data, &p) != nil || p.Bounds.empty() {
		return Placement{}
	}
	return p
}

// SavePlacement remembers the window's place. A failure only means it opens
// at its default place next time.
func SavePlacement(dir string, p Placement) {
	data, err := json.Marshal(p)
	if err != nil {
		return
	}
	_ = os.WriteFile(filepath.Join(dir, placementFile), data, 0o644)
}

// Fit is where the window opens given the screens' work areas, primary first:
// its old place, moved and sized as little as it takes to be whole on the
// screen it was mostly on, or in the middle of the primary one when that
// screen is gone.
func (r Rect) Fit(areas []Rect) Rect {
	if len(areas) == 0 {
		return r
	}
	on, most := areas[0], -1
	for _, a := range areas {
		if share := r.overlap(a); r.reachable(a) && share > most {
			on, most = a, share
		}
	}
	out := Rect{Width: min(r.Width, on.Width), Height: min(r.Height, on.Height)}
	if most < 0 {
		out.X = on.X + (on.Width-out.Width)/2
		out.Y = on.Y + (on.Height-out.Height)/2
		return out
	}
	out.X = max(on.X, min(r.X, on.X+on.Width-out.Width))
	out.Y = max(on.Y, min(r.Y, on.Y+on.Height-out.Height))
	return out
}

func (r Rect) overlap(area Rect) int {
	w := min(r.X+r.Width, area.X+area.Width) - max(r.X, area.X)
	h := min(r.Y+r.Height, area.Y+area.Height) - max(r.Y, area.Y)
	return max(w, 0) * max(h, 0)
}

func (r Rect) reachable(area Rect) bool {
	visible := min(r.X+r.Width, area.X+area.Width) - max(r.X, area.X)
	bar := r.Y + titleBar
	return visible >= minVisible && bar > area.Y && bar <= area.Y+area.Height
}
