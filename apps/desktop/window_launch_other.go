//go:build !darwin

package main

import "unsafe"

func sendWindowToBack(unsafe.Pointer) {}
func becomeRegularApp()               {}

func fullScreenInFront() bool { return false }
