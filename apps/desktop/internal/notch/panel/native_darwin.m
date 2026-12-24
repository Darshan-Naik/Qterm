// AppKit parts of the notch's window. Kept out of the Go //export preamble
// because cgo copies that preamble into two C files and duplicate symbols fail
// the link.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <objc/runtime.h>
#include <dlfcn.h>
#include "native_darwin.h"

extern void qtermNotchPointer(double x, double y);

static CGFloat qtermMainHeight(void) {
	return NSScreen.screens.firstObject.frame.size.height;
}

static NSRect qtermToCocoa(QtermNotchRect r) {
	return NSMakeRect(r.x, qtermMainHeight() - r.y - r.h, r.w, r.h);
}

// --- Screens ---

int QtermNotchScreens(QtermNotchScreen *out, int max) {
	int n = 0;
	@autoreleasepool {
		CGFloat mainHeight = qtermMainHeight();
		for (NSScreen *screen in NSScreen.screens) {
			if (n >= max) {
				break;
			}
			NSNumber *number = screen.deviceDescription[@"NSScreenNumber"];
			if (number == nil) {
				continue;
			}
			NSRect f = screen.frame;
			QtermNotchScreen s = {0};
			s.id = number.unsignedIntValue;
			s.frame = (QtermNotchRect){f.origin.x, mainHeight - NSMaxY(f), f.size.width, f.size.height};
			if (@available(macOS 12.0, *)) {
				s.safeTop = screen.safeAreaInsets.top;
				s.earLeft = screen.auxiliaryTopLeftArea.size.width;
				s.earRight = screen.auxiliaryTopRightArea.size.width;
			}
			out[n++] = s;
		}
	}
	return n;
}

// --- Pointer ---

// The system tells us of every pointer move, so nothing polls. Only moves in a
// zone, and the one that leaves it, go on to Go.
#define QTERM_MAX_ZONES 8
static QtermNotchRect qtermZones[QTERM_MAX_ZONES];
static int qtermZoneCount = 0;
static BOOL qtermWithin = NO;
static id qtermGlobalMonitor = nil;
static id qtermLocalMonitor = nil;

static BOOL qtermInZone(double x, double y) {
	for (int i = 0; i < qtermZoneCount; i++) {
		QtermNotchRect z = qtermZones[i];
		if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
			return YES;
		}
	}
	return NO;
}

static void qtermPointerAt(double *x, double *y) {
	NSPoint p = NSEvent.mouseLocation;
	*x = p.x;
	*y = qtermMainHeight() - p.y;
}

static void qtermPointerMoved(void) {
	if (qtermZoneCount == 0) {
		return;
	}
	double x, y;
	qtermPointerAt(&x, &y);
	BOOL within = qtermInZone(x, y);
	if (!within && !qtermWithin) {
		return;
	}
	qtermWithin = within;
	qtermNotchPointer(x, y);
}

static void qtermStopMonitor(id *monitor) {
	if (*monitor != nil) {
		[NSEvent removeMonitor:*monitor];
		[*monitor release];
		*monitor = nil;
	}
}

static void qtermWatch(void) {
	if (qtermZoneCount == 0) {
		qtermWithin = NO;
		qtermStopMonitor(&qtermGlobalMonitor);
		qtermStopMonitor(&qtermLocalMonitor);
		return;
	}
	double x, y;
	qtermPointerAt(&x, &y);
	qtermWithin = qtermInZone(x, y);
	NSEventMask moves = NSEventMaskMouseMoved | NSEventMaskLeftMouseDragged;
	// Moves over other apps, then moves over our own windows.
	if (qtermGlobalMonitor == nil) {
		qtermGlobalMonitor = [[NSEvent addGlobalMonitorForEventsMatchingMask:moves
		                                                            handler:^(NSEvent *event) {
			                                                            qtermPointerMoved();
		                                                            }] retain];
	}
	if (qtermLocalMonitor == nil) {
		qtermLocalMonitor = [[NSEvent addLocalMonitorForEventsMatchingMask:moves
		                                                          handler:^NSEvent *(NSEvent *event) {
			                                                          qtermPointerMoved();
			                                                          return event;
		                                                          }] retain];
	}
}

void QtermNotchWatch(const QtermNotchRect *zones, int count) {
	count = MIN(count, QTERM_MAX_ZONES);
	size_t size = sizeof(QtermNotchRect) * (size_t)count;
	NSData *copy = [[NSData alloc] initWithBytes:zones length:size];
	// Always later, even on the main thread: a pointer move can bring us here,
	// and a monitor must not be removed from inside its own handler.
	dispatch_async(dispatch_get_main_queue(), ^{
		memcpy(qtermZones, copy.bytes, size);
		qtermZoneCount = count;
		[copy release];
		qtermWatch();
	});
}

// While the island takes clicks, moves over it belong to neither monitor when
// another app is active. A tracking area on the window covers that.
@interface QtermNotchTracker : NSObject
@end

@implementation QtermNotchTracker
- (void)mouseMoved:(NSEvent *)event {
	qtermPointerMoved();
}
- (void)mouseEntered:(NSEvent *)event {
	qtermPointerMoved();
}
- (void)mouseExited:(NSEvent *)event {
	qtermPointerMoved();
}
@end

// --- Window ---

// Whether this window may take the keyboard, on the notch's windows only.
static char qtermMayTypeKey;
// Marks the notch's web view.
static char qtermFirstMouseKey;

static BOOL (*qtermWindowCanBecomeKey)(id, SEL);
static BOOL (*qtermViewAcceptsFirstMouse)(id, SEL, NSEvent *);

static BOOL qtermCanBecomeKey(id self, SEL _cmd) {
	NSNumber *mayType = objc_getAssociatedObject(self, &qtermMayTypeKey);
	return mayType != nil ? mayType.boolValue : qtermWindowCanBecomeKey(self, _cmd);
}

static BOOL qtermAcceptsFirstMouse(id self, SEL _cmd, NSEvent *event) {
	return objc_getAssociatedObject(self, &qtermFirstMouseKey) != nil ||
	       qtermViewAcceptsFirstMouse(self, _cmd, event);
}

// Puts imp in front of a class's method and returns what it had. The classes
// are shared with other windows, so each imp passes on what isn't the notch's.
// A subclass for the one object would be tidier, but AppKit aborts when a
// window changes class under it.
static IMP qtermPutInFront(Class cls, SEL sel, IMP imp) {
	Method method = class_getInstanceMethod(cls, sel);
	IMP original = method_getImplementation(method);
	if (!class_addMethod(cls, sel, imp, method_getTypeEncoding(method))) {
		method_setImplementation(method, imp);
	}
	return original;
}

static WKWebView *qtermFindWebView(NSView *view) {
	if ([view isKindOfClass:[WKWebView class]]) {
		return (WKWebView *)view;
	}
	for (NSView *sub in view.subviews) {
		WKWebView *found = qtermFindWebView(sub);
		if (found != nil) {
			return found;
		}
	}
	return nil;
}

// Private AppKit, used only where it exists. Without it the window server may
// still bring Qterm forward on a click in the panel.
@interface NSWindow (QtermNotch)
- (void)_setPreventsActivation:(BOOL)prevents;
@end

// A window on every Space still slides away and back with each Space switch.
// One that also sits in a space of its own, above the rest, stays put as the
// menu bar does. These calls are private, so they are looked up at run time
// and the window merely slides if they are ever gone.
static void qtermJoinOwnSpace(NSWindow *win) {
	typedef int Connection;
	typedef uint64_t Space;
	static Connection (*mainConnection)(void);
	static Space (*createSpace)(Connection, int, CFDictionaryRef);
	static void (*setLevel)(Connection, Space, int);
	static void (*showSpaces)(Connection, CFArrayRef);
	static void (*addWindows)(Connection, CFArrayRef, CFArrayRef);
	static Space space = 0;
	static dispatch_once_t once;
	dispatch_once(&once, ^{
		mainConnection = dlsym(RTLD_DEFAULT, "CGSMainConnectionID");
		createSpace = dlsym(RTLD_DEFAULT, "CGSSpaceCreate");
		setLevel = dlsym(RTLD_DEFAULT, "CGSSpaceSetAbsoluteLevel");
		showSpaces = dlsym(RTLD_DEFAULT, "CGSShowSpaces");
		addWindows = dlsym(RTLD_DEFAULT, "CGSAddWindowsToSpaces");
		if (!mainConnection || !createSpace || !setLevel || !showSpaces || !addWindows) {
			return;
		}
		// Flag 1: with any other the Finder draws desktop icons into the space.
		space = createSpace(mainConnection(), 1, NULL);
		if (space != 0) {
			setLevel(mainConnection(), space, INT32_MAX);
			showSpaces(mainConnection(), (__bridge CFArrayRef) @[ @(space) ]);
		}
	});
	if (space != 0 && win.windowNumber > 0) {
		addWindows(mainConnection(), (__bridge CFArrayRef) @[ @(win.windowNumber) ],
		           (__bridge CFArrayRef) @[ @(space) ]);
	}
}

static void qtermAdopt(NSWindow *win) {
	if (objc_getAssociatedObject(win, &qtermMayTypeKey) != nil) {
		return;
	}
	static dispatch_once_t once;
	dispatch_once(&once, ^{
		qtermWindowCanBecomeKey = (void *)qtermPutInFront([win class], @selector(canBecomeKeyWindow),
		                                                  (IMP)qtermCanBecomeKey);
		qtermViewAcceptsFirstMouse = (void *)qtermPutInFront(
		    [WKWebView class], @selector(acceptsFirstMouse:), (IMP)qtermAcceptsFirstMouse);
	});
	// It takes the keyboard only when told to.
	objc_setAssociatedObject(win, &qtermMayTypeKey, @NO, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
	// So it is never the key window when clicked, and the first click on such a
	// window is otherwise swallowed.
	WKWebView *web = qtermFindWebView(win.contentView);
	if (web != nil) {
		objc_setAssociatedObject(web, &qtermFirstMouseKey, @YES, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
	}
	// Above the menu bar and its items, below Spotlight and Notification Center.
	win.level = NSMainMenuWindowLevel + 3;
	win.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces |
	                         NSWindowCollectionBehaviorStationary |
	                         NSWindowCollectionBehaviorFullScreenAuxiliary |
	                         NSWindowCollectionBehaviorIgnoresCycle;
	win.animationBehavior = NSWindowAnimationBehaviorNone;
	win.excludedFromWindowsMenu = YES;
	win.hidesOnDeactivate = NO;
	// Hiding Qterm is when the notch is wanted most.
	win.canHide = NO;
	win.movable = NO;
	win.hasShadow = NO;
	if ([win respondsToSelector:@selector(_setPreventsActivation:)]) {
		[win _setPreventsActivation:YES];
	}
	static QtermNotchTracker *tracker = nil;
	if (tracker == nil) {
		tracker = [QtermNotchTracker new];
	}
	NSTrackingArea *area = [[NSTrackingArea alloc]
	    initWithRect:NSZeroRect
	         options:NSTrackingMouseMoved | NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways |
	                 NSTrackingInVisibleRect
	           owner:tracker
	        userInfo:nil];
	[win.contentView addTrackingArea:area];
	[area release];
}

void QtermNotchPlace(void *window, QtermNotchRect at) {
	NSWindow *win = (__bridge NSWindow *)window;
	if (win == nil) {
		return;
	}
	@autoreleasepool {
		qtermAdopt(win);
		[win setFrame:qtermToCocoa(at) display:YES animate:NO];
		[win orderFrontRegardless];
		qtermJoinOwnSpace(win);
	}
}

void QtermNotchSetKeyboard(void *window, int on) {
	NSWindow *win = (__bridge NSWindow *)window;
	if (win == nil) {
		return;
	}
	@autoreleasepool {
		objc_setAssociatedObject(win, &qtermMayTypeKey, @(on != 0), OBJC_ASSOCIATION_RETAIN_NONATOMIC);
		if (on) {
			[win makeKeyWindow];
			WKWebView *web = qtermFindWebView(win.contentView);
			if (web != nil) {
				[win makeFirstResponder:web];
			}
			return;
		}
		if (!win.isKeyWindow) {
			return;
		}
		// Only ordering it out gives the keyboard back to the app that had it.
		[win orderOut:nil];
		[win orderFrontRegardless];
		qtermJoinOwnSpace(win);
	}
}
