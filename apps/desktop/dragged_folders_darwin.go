//go:build darwin

package main

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework AppKit
#import <AppKit/AppKit.h>

// What is being dragged is on the drag pasteboard from the moment it enters a window.
static int qtermDraggingOnlyFolders(void) {
	@autoreleasepool {
		NSPasteboard *board = [NSPasteboard pasteboardWithName:NSPasteboardNameDrag];
		NSDictionary *options = @{NSPasteboardURLReadingFileURLsOnlyKey : @YES};
		NSArray<NSURL *> *urls = [board readObjectsForClasses:@[ [NSURL class] ] options:options];
		for (NSURL *url in urls) {
			BOOL folder = NO;
			if (![NSFileManager.defaultManager fileExistsAtPath:url.path isDirectory:&folder] || !folder) {
				return 0;
			}
		}
		return urls.count > 0;
	}
}
*/
import "C"

// draggingOnlyFolders reports whether everything being dragged is a folder.
// Main thread only.
func draggingOnlyFolders() bool { return C.qtermDraggingOnlyFolders() != 0 }
