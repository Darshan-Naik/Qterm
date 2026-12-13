//go:build !darwin

package main

import "unsafe"

func makeOverlayWindowTransparent(_ unsafe.Pointer) {}
