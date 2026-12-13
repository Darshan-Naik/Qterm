//go:build darwin

#include <CoreServices/CoreServices.h>
#include <dispatch/dispatch.h>
#include <stdint.h>
#include <string.h>

extern void qtermFSEventCallback(uintptr_t handle, char *path);

static dispatch_queue_t qtermFSQueue(void) {
    static dispatch_queue_t q = NULL;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        q = dispatch_queue_create("com.qterm.fsevents", DISPATCH_QUEUE_SERIAL);
    });
    return q;
}

static void qtermStreamCB(
    ConstFSEventStreamRef streamRef,
    void *clientCallBackInfo,
    size_t numEvents,
    void *eventPaths,
    const FSEventStreamEventFlags eventFlags[],
    const FSEventStreamEventId eventIds[]
) {
    (void)streamRef;
    (void)eventFlags;
    (void)eventIds;
    uintptr_t handle = (uintptr_t)clientCallBackInfo;
    char **paths = (char **)eventPaths;
    for (size_t i = 0; i < numEvents; i++) {
        if (paths[i] != NULL) {
            qtermFSEventCallback(handle, paths[i]);
        }
    }
}

FSEventStreamRef qtermStartFSEvents(const char *rootPath, uintptr_t handle) {
    CFStringRef cfPath = CFStringCreateWithCString(NULL, rootPath, kCFStringEncodingUTF8);
    if (!cfPath) return NULL;
    CFArrayRef paths = CFArrayCreate(NULL, (const void **)&cfPath, 1, &kCFTypeArrayCallBacks);
    CFRelease(cfPath);
    if (!paths) return NULL;

    FSEventStreamContext ctx;
    memset(&ctx, 0, sizeof(ctx));
    ctx.info = (void *)handle;

    FSEventStreamRef stream = FSEventStreamCreate(
        NULL,
        &qtermStreamCB,
        &ctx,
        paths,
        kFSEventStreamEventIdSinceNow,
        0.15,
        kFSEventStreamCreateFlagFileEvents | kFSEventStreamCreateFlagNoDefer
    );
    CFRelease(paths);
    if (!stream) return NULL;

    FSEventStreamSetDispatchQueue(stream, qtermFSQueue());
    if (!FSEventStreamStart(stream)) {
        FSEventStreamInvalidate(stream);
        FSEventStreamRelease(stream);
        return NULL;
    }
    return stream;
}

void qtermStopFSEvents(FSEventStreamRef stream) {
    if (!stream) return;
    FSEventStreamStop(stream);
    FSEventStreamInvalidate(stream);
    FSEventStreamRelease(stream);
}
