//go:build !darwin

package panel

import (
	"sync/atomic"
	"unsafe"

	"qterm/internal/notch"
)

var onPointer atomic.Pointer[func(notch.Point)]

// Screens is empty where no display has a camera housing.
func Screens() []notch.Screen { return nil }

func place(unsafe.Pointer, notch.Rect) {}
func setKeyboard(unsafe.Pointer, bool) {}
func watch([]notch.Rect)               {}
