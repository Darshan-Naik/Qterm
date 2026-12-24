//go:build darwin

#import <Foundation/Foundation.h>
#include <stdlib.h>
#include <string.h>

// Moves a file or folder to the Trash. NULL on success, else why not (the
// caller frees it).
char *qtermMoveToTrash(const char *path) {
    @autoreleasepool {
        NSString *p = [[NSFileManager defaultManager] stringWithFileSystemRepresentation:path length:strlen(path)];
        NSError *error = nil;
        if ([[NSFileManager defaultManager] trashItemAtURL:[NSURL fileURLWithPath:p]
                                          resultingItemURL:nil
                                                     error:&error]) {
            return NULL;
        }
        NSString *why = error.localizedDescription ?: @"Could not move to the Trash";
        return strdup(why.UTF8String);
    }
}
