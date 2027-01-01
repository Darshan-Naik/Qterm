//go:build darwin

package main

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa
#import <Cocoa/Cocoa.h>
#include <stdbool.h>
#include <unistd.h>

static void qtermSendToBack(void *window) {
	if (window == NULL) return;
	[(__bridge NSWindow *)window orderBack:nil];
}

// Whether another app is full screen on a screen now: a window of its own that
// fills one. Where it is and whose can be read without asking the user.
static bool qtermFullScreenInFront(void) {
	pid_t own = getpid();
	NSArray *windows = CFBridgingRelease(CGWindowListCopyWindowInfo(
		kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
	for (NSScreen *screen in [NSScreen screens]) {
		NSNumber *number = screen.deviceDescription[@"NSScreenNumber"];
		CGRect area = CGDisplayBounds(number.unsignedIntValue);
		// Beside a notch, full screen starts below it, give or take a point. A
		// window only made that large looks the same, and is as much in the way.
		CGFloat top = 0;
		if (@available(macOS 12.0, *)) top = screen.safeAreaInsets.top;
		if (top > 0) top += 4;
		for (NSDictionary *w in windows) {
			if ([w[(id)kCGWindowLayer] intValue] != 0 || [w[(id)kCGWindowOwnerPID] intValue] == own) continue;
			CGRect b;
			if (!CGRectMakeWithDictionaryRepresentation((CFDictionaryRef)w[(id)kCGWindowBounds], &b)) continue;
			if (b.origin.x <= area.origin.x && CGRectGetMaxX(b) >= CGRectGetMaxX(area) &&
				b.origin.y <= area.origin.y + top && CGRectGetMaxY(b) >= CGRectGetMaxY(area)) return true;
		}
	}
	return false;
}

static void qtermBecomeRegularApp(void) {
	[NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
}
*/
import "C"
import "unsafe"

// fullScreenInFront reports whether the user is in another app's full screen. A
// window opened then lands on top of it: that Space has no "behind".
func fullScreenInFront() bool { return bool(C.qtermFullScreenInFront()) }

// sendWindowToBack shows a window, behind whatever the user is in.
func sendWindowToBack(native unsafe.Pointer) { C.qtermSendToBack(native) }

// becomeRegularApp gives the app its Dock icon and menu without taking the
// focus. One that starts regular is brought to the front.
func becomeRegularApp() { C.qtermBecomeRegularApp() }
