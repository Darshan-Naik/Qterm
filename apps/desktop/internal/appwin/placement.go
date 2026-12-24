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
// its old place exactly, or, when the screen that was on is gone, its old size
// as far as it fits in the middle of the primary one.
func (r Rect) Fit(areas []Rect) Rect {
	if len(areas) == 0 {
		return r
	}
	for _, a := range areas {
		if r.reachable(a) {
			return r
		}
	}
	main := areas[0]
	out := Rect{Width: min(r.Width, main.Width), Height: min(r.Height, main.Height)}
	out.X = main.X + (main.Width-out.Width)/2
	out.Y = main.Y + (main.Height-out.Height)/2
	return out
}

func (r Rect) reachable(area Rect) bool {
	visible := min(r.X+r.Width, area.X+area.Width) - max(r.X, area.X)
	bar := r.Y + titleBar
	return visible >= minVisible && bar > area.Y && bar <= area.Y+area.Height
}
