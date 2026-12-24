package notch

const (
	// PanelWidth and PanelHeight are the window behind the island. It is
	// see-through and lets clicks by except over what is drawn. The height
	// leaves room for a reply with a menu open under it.
	PanelWidth  = 460
	PanelHeight = 560

	// A housing outside these widths is a misreading, not a housing.
	minHousingWidth     = 120
	maxHousingWidth     = 320
	defaultHousingWidth = 186

	// How far past the island's edge the pointer still counts as on it. More
	// once open, so drifting over the edge doesn't snap it shut.
	restCushion  = 4
	alertCushion = 10
	hubCushion   = 16
)

// Point is a place on the desktop: points, y down, from the main screen's
// top left corner.
type Point struct{ X, Y int }

// Rect is an area of the desktop, in the same terms as Point.
type Rect struct{ X, Y, W, H int }

// Contains reports whether p is in r, edges included: a pointer pushed
// against the top of the screen sits right on one.
func (r Rect) Contains(p Point) bool {
	return p.X >= r.X && p.X <= r.X+r.W && p.Y >= r.Y && p.Y <= r.Y+r.H
}

// Screen is a display as the system describes it.
type Screen struct {
	ID    uint32
	Frame Rect
	// SafeTop is the strip the camera housing takes from the top. 0 on a
	// display without one: external screens, older laptops, desktop Macs.
	SafeTop int
	// EarLeft and EarRight are the usable widths either side of the housing.
	EarLeft  int
	EarRight int
}

// Display is a screen the notch can live on.
type Display struct {
	ID      uint32
	Frame   Rect
	Housing Housing
	// Center is the x the housing is centred on.
	Center int
}

// Displays picks the screens with a camera housing. The rest get none, and
// system notifications say it all there.
func Displays(screens []Screen) []Display {
	out := []Display{}
	for _, s := range screens {
		if s.SafeTop <= 0 || s.Frame.W <= 0 {
			continue
		}
		d := Display{
			ID: s.ID, Frame: s.Frame,
			Housing: Housing{Width: defaultHousingWidth, Height: s.SafeTop},
			Center:  s.Frame.X + s.Frame.W/2,
		}
		if s.EarLeft > 0 && s.EarRight > 0 {
			if w := s.Frame.W - s.EarLeft - s.EarRight; w >= minHousingWidth && w <= maxHousingWidth {
				d.Housing.Width = w
				d.Center = s.Frame.X + s.EarLeft + w/2
			}
		}
		out = append(out, d)
	}
	return out
}

// PanelRect is where a display's panel goes: hanging from the top edge,
// centred on the housing.
func (d Display) PanelRect() Rect {
	return Rect{X: d.Center - PanelWidth/2, Y: d.Frame.Y, W: PanelWidth, H: PanelHeight}
}

// Size is how much of its panel an island covers. Zero draws nothing.
type Size struct {
	W int `json:"w"`
	H int `json:"h"`
}

func (s Size) visible() bool { return s.W > 0 && s.H > 0 }

// clamp keeps a page's report inside its panel.
func (s Size) clamp() Size {
	return Size{W: min(max(s.W, 0), PanelWidth), H: min(max(s.H, 0), PanelHeight)}
}

// Island is the area drawn of size s, or the housing itself when nothing is,
// grown by cushion on every side but the top.
func (d Display) Island(s Size, cushion int) Rect {
	if !s.visible() {
		s = Size{W: d.Housing.Width, H: d.Housing.Height}
	}
	return Rect{
		X: d.Center - s.W/2 - cushion,
		Y: d.Frame.Y,
		W: s.W + 2*cushion,
		H: s.H + cushion,
	}
}
