//go:build darwin

package sysidle

/*
#cgo LDFLAGS: -framework ApplicationServices -framework CoreFoundation
#include <ApplicationServices/ApplicationServices.h>
#include <stdbool.h>

static double qtermIdleSeconds(void) {
	return CGEventSourceSecondsSinceLastEventType(kCGEventSourceStateCombinedSessionState, kCGAnyInputEventType);
}

static bool qtermScreenLocked(void) {
	CFDictionaryRef session = CGSessionCopyCurrentDictionary();
	if (session == NULL) return false;
	CFTypeRef value = CFDictionaryGetValue(session, CFSTR("CGSSessionScreenIsLocked"));
	bool on = value != NULL && CFGetTypeID(value) == CFBooleanGetTypeID() && CFBooleanGetValue((CFBooleanRef)value);
	CFRelease(session);
	return on;
}
*/
import "C"
import "time"

func idle() (time.Duration, bool) {
	secs := float64(C.qtermIdleSeconds())
	if secs < 0 {
		return 0, false
	}
	return time.Duration(secs * float64(time.Second)), true
}

func locked() bool { return bool(C.qtermScreenLocked()) }
