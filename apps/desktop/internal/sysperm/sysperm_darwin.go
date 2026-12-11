//go:build darwin

package sysperm

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework ApplicationServices -framework CoreGraphics -framework AVFoundation -framework Foundation
#import <ApplicationServices/ApplicationServices.h>
#import <CoreGraphics/CoreGraphics.h>
#import <AVFoundation/AVFoundation.h>
#import <Foundation/Foundation.h>
#include <string.h>
#include <stdlib.h>

static bool qtermAXTrusted(bool prompt) {
	NSDictionary *opts = @{(__bridge id)kAXTrustedCheckOptionPrompt: prompt ? @YES : @NO};
	return AXIsProcessTrustedWithOptions((__bridge CFDictionaryRef)opts);
}

static bool qtermScreenOK(bool request) {
	if (@available(macOS 10.15, *)) {
		if (request) {
			return CGRequestScreenCaptureAccess();
		}
		return CGPreflightScreenCaptureAccess();
	}
	return true;
}

static int qtermMediaState(const char *media) {
	AVMediaType type = nil;
	if (strcmp(media, "audio") == 0) {
		type = AVMediaTypeAudio;
	} else if (strcmp(media, "video") == 0) {
		type = AVMediaTypeVideo;
	} else {
		return 3;
	}
	AVAuthorizationStatus status = [AVCaptureDevice authorizationStatusForMediaType:type];
	switch (status) {
	case AVAuthorizationStatusAuthorized:
		return 0;
	case AVAuthorizationStatusNotDetermined:
		return 1;
	default:
		return 2;
	}
}

static void qtermAskMedia(const char *media) {
	AVMediaType type = strcmp(media, "audio") == 0 ? AVMediaTypeAudio : AVMediaTypeVideo;
	dispatch_semaphore_t sem = dispatch_semaphore_create(0);
	[AVCaptureDevice requestAccessForMediaType:type completionHandler:^(BOOL granted) {
		(void)granted;
		dispatch_semaphore_signal(sem);
	}];
	dispatch_semaphore_wait(sem, DISPATCH_TIME_FOREVER);
}
*/
import "C"
import (
	"os/exec"
	"unsafe"

	"qterm/internal/keepawake"
)

func mediaState(kind string) State {
	cstr := C.CString(kind)
	defer C.free(unsafe.Pointer(cstr))
	switch int(C.qtermMediaState(cstr)) {
	case 0:
		return Granted
	case 1:
		return Unset
	case 2:
		return Denied
	default:
		return Unsupported
	}
}

func askMedia(kind string) {
	cstr := C.CString(kind)
	defer C.free(unsafe.Pointer(cstr))
	C.qtermAskMedia(cstr)
}

// Get reads current TCC / Accessibility / lid-closed status.
func Get() Snapshot {
	ax := Denied
	if bool(C.qtermAXTrusted(false)) {
		ax = Granted
	}
	screen := Denied
	if bool(C.qtermScreenOK(false)) {
		screen = Granted
	}
	return Snapshot{
		Accessibility:        ax,
		ScreenRecording:      screen,
		Microphone:           mediaState("audio"),
		Camera:               mediaState("video"),
		ComputerUseAvailable: false,
		KeepAwakeLidClosed:   lidState(),
	}
}

// Request prompts or opens System Settings for one permission.
func Request(id ID) Snapshot {
	before := Get()
	switch id {
	case Accessibility:
		_ = C.qtermAXTrusted(true)
		openPrivacyPane("Privacy_Accessibility")
	case ScreenRecording:
		_ = C.qtermScreenOK(true)
		openPrivacyPane("Privacy_ScreenCapture")
	case Microphone:
		if before.Microphone == Unset {
			askMedia("audio")
		} else {
			openPrivacyPane("Privacy_Microphone")
		}
	case Camera:
		if before.Camera == Unset {
			askMedia("video")
		} else {
			openPrivacyPane("Privacy_Camera")
		}
	}
	return Get()
}

// AuthorizeLidClosed installs the one-time admin rule for lid-closed keep-awake.
func AuthorizeLidClosed() AuthResult {
	ok, message := keepawake.AuthorizeLidClosed()
	return AuthResult{OK: ok, Message: message}
}

func lidState() State {
	switch keepawake.LidClosedState() {
	case "granted":
		return Granted
	case "unset":
		return Unset
	default:
		return Unsupported
	}
}

func openPrivacyPane(pane string) {
	url := "x-apple.systempreferences:com.apple.preference.security?" + pane
	_ = exec.Command("open", url).Start()
}
