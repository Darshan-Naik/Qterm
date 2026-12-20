// Package notch reads MacBook camera-notch geometry and holds the pure rules
// behind the notch overlay: what kind of alert a notification is, how long it
// stays, and which part of the overlay window takes clicks.
package notch

import "unsafe"

const (
	// FallbackNotchWidth is used when AppKit reports no usable side areas.
	FallbackNotchWidth = 186.0
	// MinNotchWidth / MaxNotchWidth bound a believable hardware notch.
	MinNotchWidth = 120.0
	MaxNotchWidth = 320.0
	// DefaultMenuBarHeight is the menu bar on a display without a notch.
	DefaultMenuBarHeight = 24.0
)

// Rect is a frame in global points with a top-left origin on the primary
// display, the same space the cursor position is read in.
type Rect struct {
	X float64
	Y float64
	W float64
	H float64
}

// Screen is one connected display and its notch, if it has one.
type Screen struct {
	// ID is the display's CGDirectDisplayID (NSScreenNumber).
	ID            uint32
	Frame         Rect
	HasNotch      bool
	NotchWidth    float64
	NotchHeight   float64
	MenuBarHeight float64
}

// rawScreen is what AppKit reports before it is turned into a Screen.
type rawScreen struct {
	id       uint32
	frame    Rect
	safeTop  float64
	leftAux  float64
	rightAux float64
	topInset float64
}

// Screens returns every connected display. Empty off macOS.
func Screens() []Screen {
	raw := readScreens()
	out := make([]Screen, 0, len(raw))
	for _, r := range raw {
		out = append(out, screenFrom(r))
	}
	return out
}

// HasNotchedScreen reports whether any connected display has a camera notch.
func HasNotchedScreen() bool {
	for _, s := range Screens() {
		if s.HasNotch {
			return true
		}
	}
	return false
}

// Pin lifts a window above the menu bar and places it at r exactly, where
// AppKit would otherwise push a top-edge window down below the menu bar.
func Pin(nsWindow unsafe.Pointer, r Rect) {
	if nsWindow == nil || r.W <= 0 || r.H <= 0 {
		return
	}
	pinWindow(nsWindow, r)
}

func screenFrom(r rawScreen) Screen {
	s := Screen{ID: r.id, Frame: r.frame}
	s.HasNotch = r.safeTop > 0
	if s.HasNotch {
		s.NotchHeight = r.safeTop
		s.NotchWidth = notchWidth(r.frame.W, r.leftAux, r.rightAux)
	}
	switch {
	case r.topInset > 0:
		s.MenuBarHeight = r.topInset
	case s.HasNotch:
		s.MenuBarHeight = s.NotchHeight
	default:
		s.MenuBarHeight = DefaultMenuBarHeight
	}
	return s
}

// notchWidth is the gap between the menu bar areas either side of the notch.
func notchWidth(frameW, left, right float64) float64 {
	w := 0.0
	if left > 0 && right > 0 {
		w = frameW - left - right
	}
	if w < MinNotchWidth || w > MaxNotchWidth {
		return FallbackNotchWidth
	}
	return w
}
