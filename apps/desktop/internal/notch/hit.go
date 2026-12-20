package notch

// Box is an area in global points: left, top, right and bottom edges.
type Box struct {
	Left   float64
	Top    float64
	Right  float64
	Bottom float64
}

// Contains reports whether the point is inside the box, edges included.
func (b Box) Contains(x, y float64) bool {
	return x >= b.Left && x <= b.Right && y >= b.Top && y <= b.Bottom
}

// Footprint is the island's visible size as the overlay last drew it.
type Footprint struct {
	Width     float64
	Height    float64
	TopOffset float64
}

// Visible reports whether the island is drawn at all.
func (f Footprint) Visible() bool { return f.Width > 0 && f.Height > 0 }

// IslandBox is where the overlay takes the cursor: the drawn island plus a
// cushion, or the hardware notch itself while nothing is drawn, so hovering
// the notch can still open the hub.
func IslandBox(window Rect, s Screen, f Footprint, cushion float64) Box {
	centerX := window.X + window.W/2
	top := window.Y
	if f.Visible() {
		half := f.Width/2 + cushion
		t := top + f.TopOffset - cushion
		if t < top {
			t = top
		}
		return Box{Left: centerX - half, Top: t, Right: centerX + half, Bottom: top + f.TopOffset + f.Height + cushion}
	}
	half := s.NotchWidth / 2
	if half < 80 {
		half = 80
	}
	half += 6
	h := s.NotchHeight
	if h < 28 {
		h = 28
	}
	return Box{Left: centerX - half, Top: top, Right: centerX + half, Bottom: top + h + 6}
}

// WindowRect centers an overlay window of w×h on the top edge of s.
func WindowRect(s Screen, w, h float64) Rect {
	return Rect{X: s.Frame.X + (s.Frame.W-w)/2, Y: s.Frame.Y, W: w, H: h}
}
