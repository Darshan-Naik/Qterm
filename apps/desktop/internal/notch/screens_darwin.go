//go:build darwin

package notch

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa
#import <Cocoa/Cocoa.h>

typedef struct {
	unsigned int id;
	double x, y, w, h;
	double safeTop, leftAux, rightAux, topInset;
} QtermNotchScreen;

// Reads every NSScreen in top-left global points. AppKit wants the main
// thread; a call from elsewhere waits for it there.
static int QtermNotchScreens(QtermNotchScreen *out, int max) {
	__block int n = 0;
	void (^work)(void) = ^{
		@autoreleasepool {
			NSArray<NSScreen *> *screens = [NSScreen screens];
			if (screens.count == 0) {
				return;
			}
			CGFloat primaryH = screens.firstObject.frame.size.height;
			for (NSScreen *s in screens) {
				if (n >= max) {
					break;
				}
				NSNumber *num = [s.deviceDescription objectForKey:@"NSScreenNumber"];
				if (num == nil) {
					continue;
				}
				NSRect f = s.frame;
				NSRect v = s.visibleFrame;
				QtermNotchScreen *o = &out[n];
				o->id = [num unsignedIntValue];
				o->x = f.origin.x;
				o->y = primaryH - (f.origin.y + f.size.height);
				o->w = f.size.width;
				o->h = f.size.height;
				o->safeTop = 0;
				o->leftAux = 0;
				o->rightAux = 0;
				if (@available(macOS 12.0, *)) {
					o->safeTop = s.safeAreaInsets.top;
					o->leftAux = s.auxiliaryTopLeftArea.size.width;
					o->rightAux = s.auxiliaryTopRightArea.size.width;
				}
				o->topInset = (f.origin.y + f.size.height) - (v.origin.y + v.size.height);
				n++;
			}
		}
	};
	if ([NSThread isMainThread]) {
		work();
	} else {
		dispatch_sync(dispatch_get_main_queue(), work);
	}
	return n;
}

// Level 27 (main menu + 3) sits above the menu bar and its status items, so
// the island meets the hardware notch, and below Spotlight and Notification
// Center. setFrame skips the clamp that keeps windows under the menu bar.
static void QtermNotchPin(void *nsWindowPtr, double x, double y, double w, double h) {
	if (nsWindowPtr == NULL) {
		return;
	}
	NSWindow *win = (__bridge NSWindow *)nsWindowPtr;
	dispatch_async(dispatch_get_main_queue(), ^{
		@autoreleasepool {
			[win setLevel:(NSMainMenuWindowLevel + 3)];
			[win setCollectionBehavior:(NSWindowCollectionBehaviorCanJoinAllSpaces |
			                            NSWindowCollectionBehaviorFullScreenAuxiliary |
			                            NSWindowCollectionBehaviorStationary |
			                            NSWindowCollectionBehaviorIgnoresCycle)];
			[win setHasShadow:NO];
			NSArray<NSScreen *> *screens = [NSScreen screens];
			if (screens.count == 0) {
				return;
			}
			CGFloat primaryH = screens.firstObject.frame.size.height;
			[win setFrame:NSMakeRect(x, primaryH - y - h, w, h) display:YES animate:NO];
		}
	});
}
*/
import "C"
import "unsafe"

const maxScreens = 16

func readScreens() []rawScreen {
	var buf [maxScreens]C.QtermNotchScreen
	n := int(C.QtermNotchScreens(&buf[0], C.int(maxScreens)))
	out := make([]rawScreen, 0, n)
	for i := 0; i < n; i++ {
		s := buf[i]
		out = append(out, rawScreen{
			id:       uint32(s.id),
			frame:    Rect{X: float64(s.x), Y: float64(s.y), W: float64(s.w), H: float64(s.h)},
			safeTop:  float64(s.safeTop),
			leftAux:  float64(s.leftAux),
			rightAux: float64(s.rightAux),
			topInset: float64(s.topInset),
		})
	}
	return out
}

func pinWindow(nsWindow unsafe.Pointer, r Rect) {
	C.QtermNotchPin(nsWindow, C.double(r.X), C.double(r.Y), C.double(r.W), C.double(r.H))
}
