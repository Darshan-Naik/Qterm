//go:build !darwin

package main

import "unsafe"

func sendWindowToBack(unsafe.Pointer) {}
func becomeRegularApp()               {}
