//go:build darwin

package panel

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa -framework WebKit
#include "native_darwin.h"
*/
import "C"
import (
	"math"
	"sync/atomic"
	"unsafe"

	"qterm/internal/notch"
)

const maxScreens = 16

// onPointer is told of pointer moves in the watched zones, on the main thread.
var onPointer atomic.Pointer[func(notch.Point)]

//export qtermNotchPointer
func qtermNotchPointer(x, y C.double) {
	if fn := onPointer.Load(); fn != nil {
		(*fn)(notch.Point{X: int(math.Round(float64(x))), Y: int(math.Round(float64(y)))})
	}
}

func rect(r notch.Rect) C.QtermNotchRect {
	return C.QtermNotchRect{x: C.double(r.X), y: C.double(r.Y), w: C.double(r.W), h: C.double(r.H)}
}

// Screens reads every connected display. Call it on the main thread.
func Screens() []notch.Screen {
	var raw [maxScreens]C.QtermNotchScreen
	n := int(C.QtermNotchScreens(&raw[0], maxScreens))
	out := make([]notch.Screen, 0, n)
	round := func(v C.double) int { return int(math.Round(float64(v))) }
	for _, s := range raw[:n] {
		out = append(out, notch.Screen{
			ID:      uint32(s.id),
			Frame:   notch.Rect{X: round(s.frame.x), Y: round(s.frame.y), W: round(s.frame.w), H: round(s.frame.h)},
			SafeTop: round(s.safeTop), EarLeft: round(s.earLeft), EarRight: round(s.earRight),
		})
	}
	return out
}

func place(window unsafe.Pointer, r notch.Rect) {
	C.QtermNotchPlace(window, rect(r))
}

func setKeyboard(window unsafe.Pointer, on bool) {
	v := C.int(0)
	if on {
		v = 1
	}
	C.QtermNotchSetKeyboard(window, v)
}

func watch(zones []notch.Rect) {
	if len(zones) == 0 {
		C.QtermNotchWatch(nil, 0)
		return
	}
	raw := make([]C.QtermNotchRect, len(zones))
	for i, z := range zones {
		raw[i] = rect(z)
	}
	C.QtermNotchWatch(&raw[0], C.int(len(raw)))
}
