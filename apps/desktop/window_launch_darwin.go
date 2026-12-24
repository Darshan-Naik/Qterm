//go:build darwin

package main

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa
#import <Cocoa/Cocoa.h>

static void qtermSendToBack(void *window) {
	if (window == NULL) return;
	[(__bridge NSWindow *)window orderBack:nil];
}

static void qtermBecomeRegularApp(void) {
	[NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
}
*/
import "C"
import "unsafe"

// sendWindowToBack puts a window behind whatever the user is in.
func sendWindowToBack(native unsafe.Pointer) { C.qtermSendToBack(native) }

// becomeRegularApp gives the app its Dock icon and menu without taking the
// focus. One that starts regular is brought to the front.
func becomeRegularApp() { C.qtermBecomeRegularApp() }
