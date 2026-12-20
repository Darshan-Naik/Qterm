//go:build !darwin

package notch

import "unsafe"

func readScreens() []rawScreen { return nil }

func pinWindow(_ unsafe.Pointer, _ Rect) {}
