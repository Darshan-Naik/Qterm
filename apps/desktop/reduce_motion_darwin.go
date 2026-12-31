//go:build darwin

package main

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework AppKit
#import <AppKit/AppKit.h>

static bool qtermReduceMotion(void) {
	return [[NSWorkspace sharedWorkspace] accessibilityDisplayShouldReduceMotion];
}
*/
import "C"

// systemReducesMotion is the Mac's own Reduce Motion choice.
func systemReducesMotion() bool { return bool(C.qtermReduceMotion()) }
