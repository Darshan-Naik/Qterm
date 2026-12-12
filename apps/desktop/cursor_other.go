//go:build !darwin

package main

func cursorScreenPoint() (int, int, bool) {
	return 0, 0, false
}
