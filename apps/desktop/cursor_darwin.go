//go:build darwin

package main

/*
#cgo LDFLAGS: -framework CoreGraphics -framework CoreFoundation
#include <CoreGraphics/CoreGraphics.h>
#include <CoreFoundation/CoreFoundation.h>

static int qtermCursorScreenPoint(int *x, int *y) {
	CGEventRef ev = CGEventCreate(NULL);
	if (ev == NULL) {
		return 0;
	}
	CGPoint pt = CGEventGetLocation(ev);
	CFRelease(ev);
	*x = (int)(pt.x + 0.5);
	*y = (int)(pt.y + 0.5);
	return 1;
}
*/
import "C"

func cursorScreenPoint() (int, int, bool) {
	var x, y C.int
	if C.qtermCursorScreenPoint(&x, &y) == 0 {
		return 0, 0, false
	}
	return int(x), int(y), true
}
