//go:build !darwin && !engine

package appwin

import "unsafe"

func makeTransparent(_ unsafe.Pointer) {}
