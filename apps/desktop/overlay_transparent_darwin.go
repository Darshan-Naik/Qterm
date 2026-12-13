//go:build darwin

package main

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa -framework WebKit
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

static void qtermClearWebViews(NSView *view) {
	if (view == nil) {
		return;
	}
	if ([view isKindOfClass:[WKWebView class]]) {
		WKWebView *wv = (WKWebView *)view;
		@try {
			[wv setValue:@NO forKey:@"drawsBackground"];
		} @catch (NSException *ignored) {}
		if (@available(macOS 12.0, *)) {
			wv.underPageBackgroundColor = [NSColor clearColor];
		}
		wv.wantsLayer = YES;
		wv.layer.backgroundColor = [NSColor clearColor].CGColor;
		wv.layer.opaque = NO;
	}
	for (NSView *sub in view.subviews) {
		qtermClearWebViews(sub);
	}
}

static void QtermMakeOverlayWindowTransparent(void *nsWindowPtr) {
	if (nsWindowPtr == NULL) {
		return;
	}
	NSWindow *win = (__bridge NSWindow *)nsWindowPtr;
	dispatch_async(dispatch_get_main_queue(), ^{
		@autoreleasepool {
			[win setOpaque:NO];
			[win setBackgroundColor:[NSColor clearColor]];
			[win setHasShadow:NO];
			[win setMovableByWindowBackground:NO];
			NSView *content = [win contentView];
			if (content != nil) {
				content.wantsLayer = YES;
				content.layer.backgroundColor = [NSColor clearColor].CGColor;
				content.layer.opaque = NO;
				qtermClearWebViews(content);
			}
			[win invalidateShadow];
		}
	});
}
*/
import "C"
import "unsafe"

func makeOverlayWindowTransparent(native unsafe.Pointer) {
	if native == nil {
		return
	}
	C.QtermMakeOverlayWindowTransparent(native)
}
