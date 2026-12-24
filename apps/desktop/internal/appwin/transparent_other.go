//go:build !darwin

package appwin

import "unsafe"

func makeTransparent(_ unsafe.Pointer) {}
