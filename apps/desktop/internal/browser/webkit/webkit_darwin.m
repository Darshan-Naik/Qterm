//go:build !engine

#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <QuartzCore/QuartzCore.h>
#import <objc/message.h>
#import <objc/runtime.h>
#include "webkit_darwin.h"
#import "agent_view_darwin.h"
#include "_cgo_export.h"

// Everything here runs on the main thread. The C entry points copy their
// arguments into Foundation objects first (Go frees the C strings on return)
// and then hop over with dispatch_async.

static NSString *const kHandlerName = @"qtermBrowser";
// Saved passwords run in a world of their own: the page shares its DOM but
// can't post as it, so a message on this handler is the app's own script.
static NSString *const kPasswordsHandler = @"qtermPasswords";
static NSString *const kPasswordsWorld = @"qterm-passwords";
static NSString *gPasswordScript;
static const int64_t kSlowPage = 2500 * NSEC_PER_MSEC;
// WebKitErrorFrameLoadInterruptedByPolicyChange, which has no public name.
static const NSInteger kFrameLoadInterrupted = 102;
static const int64_t kLongestPose = 10 * NSEC_PER_SEC;

static WKContentWorld *passwordsWorld(void) {
	return [WKContentWorld worldWithName:kPasswordsWorld];
}

// The site a frame belongs to, as WebKit knows it (never what the page says).
static NSString *originOf(WKSecurityOrigin *o) {
	NSString *proto = o.protocol.lowercaseString;
	if (!o.host.length || !([proto isEqualToString:@"https"] || [proto isEqualToString:@"http"])) return @"";
	NSString *host = o.host.lowercaseString;
	if ([host containsString:@":"]) host = [NSString stringWithFormat:@"[%@]", host];
	if (o.port == 0) return [NSString stringWithFormat:@"%@://%@", proto, host];
	return [NSString stringWithFormat:@"%@://%@:%ld", proto, host, (long)o.port];
}


@class QBWEntry;

@interface QBWPopWindowDelegate : NSObject <NSWindowDelegate>
@property(nonatomic, weak) QBWEntry *entry;
@end

@interface QBWEntry : NSObject <WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate>
@property(nonatomic, copy) NSString *tabID;
@property(nonatomic, strong) WKWebView *webView;
@property(nonatomic, strong) NSWindow *popWindow;
@property(nonatomic, strong) QBWPopWindowDelegate *popDelegate;
@property(nonatomic, strong) QBWAgentView *agentView;
@property(nonatomic) BOOL observing;
@property(nonatomic) BOOL backgroundRestored;
// The panel has the page in view, at frame in the app's window, inside paneID.
@property(nonatomic) BOOL onShow;
@property(nonatomic, copy) NSString *paneID;
@property(nonatomic) NSRect place;
// An agent is using the page: it stays awake wherever it is.
@property(nonatomic) BOOL held;
// Pictures being taken of it, which need it drawn.
@property(nonatomic) int posing;
// Pages waiting to hear whether they may use the camera or microphone.
@property(nonatomic, strong) NSMutableDictionary<NSNumber *, void (^)(WKPermissionDecision)> *mediaAsks API_AVAILABLE(macos(12.0));
// Active downloads keyed by WKDownload -> destination NSURL.
@property(nonatomic, strong) NSMapTable<id, NSURL *> *downloads API_AVAILABLE(macos(11.3));
@end

static long long gMediaSeq;

static NSMutableDictionary<NSString *, QBWEntry *> *gEntries;
static __weak NSWindow *gHost;
static id gExtController;
static NSMutableDictionary<NSString *, id> *gExtContexts;
static NSMutableDictionary<NSString *, NSWindow *> *gExtWindows;

API_AVAILABLE(macos(15.4))
static WKWebExtensionController *sharedExtController(void) {
	if (!gExtController) {
		WKWebExtensionControllerConfiguration *cfg = [WKWebExtensionControllerConfiguration defaultConfiguration];
		gExtController = [[WKWebExtensionController alloc] initWithConfiguration:cfg];
	}
	return (WKWebExtensionController *)gExtController;
}

@interface QBWExtWindowDelegate : NSObject <NSWindowDelegate>
@property(nonatomic, copy) NSString *windowKey;
@end

@implementation QBWExtWindowDelegate
- (void)windowWillClose:(NSNotification *)note {
	if (self.windowKey && gExtWindows) {
		[gExtWindows removeObjectForKey:self.windowKey];
	}
}
@end

static NSString *str(const char *s) {
	return s ? [NSString stringWithUTF8String:s] : @"";
}

static char *cstr(NSString *s) {
	return (char *)[(s ?: @"") UTF8String];
}

static QBWEntry *entryFor(NSString *tabID) {
	return gEntries[tabID];
}

// The app's own web view: the one WKWebView in the host window that isn't a
// tab. Tab views are placed over it, in its coordinate space.
static WKWebView *findAppWebView(NSView *view) {
	for (NSView *sub in view.subviews) {
		if ([sub isKindOfClass:[WKWebView class]]) {
			BOOL mine = NO;
			for (QBWEntry *e in gEntries.allValues) {
				if (e.webView == sub) { mine = YES; break; }
			}
			if (!mine) return (WKWebView *)sub;
		}
		WKWebView *found = findAppWebView(sub);
		if (found) return found;
	}
	return nil;
}

// MARK: where a page is

// Where a page is kept while it has to be drawn and nobody is to see it: a
// window of one point, out of view on every Space, which stays when the app is
// hidden. WebKit goes by the window a page is in, so there the page is visible
// to itself: its timers run at full speed and it can be pictured. The pointer
// and the keyboard can't reach it.
static NSPanel *gStage;

static NSView *stageView(void) {
	if (!gStage) {
		NSRect spot = NSMakeRect(-30000, -30000, 1, 1);
		gStage = [[NSPanel alloc] initWithContentRect:spot
		                                    styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
		                                      backing:NSBackingStoreBuffered
		                                        defer:NO];
		gStage.releasedWhenClosed = NO;
		gStage.opaque = NO;
		gStage.backgroundColor = NSColor.clearColor;
		gStage.hasShadow = NO;
		gStage.ignoresMouseEvents = YES;
		gStage.canHide = NO;
		gStage.hidesOnDeactivate = NO;
		gStage.excludedFromWindowsMenu = YES;
		gStage.accessibilityElement = NO;
		gStage.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorStationary |
		                            NSWindowCollectionBehaviorIgnoresCycle | NSWindowCollectionBehaviorFullScreenAuxiliary;
		// AppKit would move it back onto a screen.
		[gStage setFrame:spot display:NO];
	}
	gStage.appearance = gHost.effectiveAppearance;
	if (!gStage.isVisible) [gStage orderBack:nil];
	return gStage.contentView;
}

// The stage is only up while a page is on it.
static void clearStage(void) {
	if (gStage.isVisible && gStage.contentView.subviews.count == 0) [gStage orderOut:nil];
}

// Whether a covered window counts as out of view for the page. WebKit has no
// public name for it; without it a covered page sleeps, which the agent is told.
// Returns whether anything changed.
static BOOL sleepWhenCovered(WKWebView *wv, BOOL on) {
	SEL get = NSSelectorFromString(@"_windowOcclusionDetectionEnabled");
	SEL set = NSSelectorFromString(@"_setWindowOcclusionDetectionEnabled:");
	if (![wv respondsToSelector:get] || ![wv respondsToSelector:set]) return NO;
	if (((BOOL (*)(id, SEL))objc_msgSend)(wv, get) == on) return NO;
	((void (*)(id, SEL, BOOL))objc_msgSend)(wv, set, on);
	return YES;
}

// WebKit looks at whether a page is visible only when its view or window
// changes. Has it look now, keeping the keyboard where it was.
static void lookAgain(WKWebView *wv) {
	if (wv.hidden || !wv.window || (wv.window.occlusionState & NSWindowOcclusionStateVisible)) return;
	NSWindow *window = wv.window;
	NSResponder *typing = window.firstResponder;
	BOOL mine = [typing isKindOfClass:[NSView class]] && [(NSView *)typing isDescendantOf:wv];
	wv.hidden = YES;
	wv.hidden = NO;
	if (mine) [window makeFirstResponder:typing];
}

// Web Inspector docked in a page is laid out beside it, and doesn't move along.
static BOOL inspectorDocked(WKWebView *wv) {
	SEL inspector = NSSelectorFromString(@"_inspector"), attached = NSSelectorFromString(@"isAttached");
	id it = [wv respondsToSelector:inspector] ? ((id (*)(id, SEL))objc_msgSend)(wv, inspector) : nil;
	return [it respondsToSelector:attached] && ((BOOL (*)(id, SEL))objc_msgSend)(it, attached);
}

static void moveTo(WKWebView *wv, NSView *parent, NSRect frame) {
	[CATransaction begin];
	[CATransaction setDisableActions:YES];
	if (wv.superview != parent) {
		// In one go, so the page is never without a window.
		WKWebView *app = parent == gHost.contentView ? findAppWebView(parent) : nil;
		if (app && app.superview == parent) {
			[parent addSubview:wv positioned:NSWindowAbove relativeTo:app];
		} else {
			[parent addSubview:wv];
		}
	}
	if (!NSEqualRects(wv.frame, frame)) wv.frame = frame;
	[CATransaction commit];
}

// Puts a page where it belongs: in view, asleep behind the others, or on the
// stage while it must stay awake. Everything that changes one of those calls it.
static void settle(QBWEntry *e) {
	WKWebView *wv = e.webView;
	if (!wv) return;
	BOOL awake = e.held || e.posing > 0;
	BOOL changed = sleepWhenCovered(wv, !awake);
	if (!e.popWindow) {
		NSView *home = gHost.contentView;
		if (home && e.onShow && (gHost.isVisible || !awake)) {
			moveTo(wv, home, e.place);
			if (wv.hidden) wv.hidden = NO;
		} else if (awake && !inspectorDocked(wv)) {
			moveTo(wv, stageView(), NSMakeRect(0, 0, wv.frame.size.width, wv.frame.size.height));
			if (wv.hidden) wv.hidden = NO;
		} else {
			if (!wv.hidden) wv.hidden = YES;
			if (home) moveTo(wv, home, wv.frame);
		}
		clearStage();
	}
	if (changed) lookAgain(wv);
}

static void setOnShow(QBWEntry *e, BOOL on) {
	if (e.onShow == on) return;
	e.onShow = on;
	settle(e);
}

// Notices the app's window being put away (closed, minimised, the app hidden)
// and brought back. A window that is only covered needs nothing done.
@interface QBWHostWatch : NSObject
@end

@implementation QBWHostWatch
- (void)observeValueForKeyPath:(NSString *)keyPath ofObject:(id)object change:(NSDictionary *)change context:(void *)context {
	for (QBWEntry *e in gEntries.allValues) {
		if (!e.held || !e.onShow) continue;
		settle(e);
		// WebKit takes the window going away for the last word on it.
		dispatch_async(dispatch_get_main_queue(), ^{
			if (e.held && e.webView) lookAgain(e.webView);
		});
	}
}
@end

static void reportState(QBWEntry *e, int finished) {
	WKWebView *wv = e.webView;
	if (!wv) return;
	qbwOnState(cstr(e.tabID), cstr(wv.URL.absoluteString), cstr(wv.title), wv.isLoading ? 1 : 0,
	           wv.estimatedProgress, wv.canGoBack ? 1 : 0, wv.canGoForward ? 1 : 0, finished);
}

@implementation QBWPopWindowDelegate
- (void)windowWillClose:(NSNotification *)note {
	QBWEntry *e = self.entry;
	if (!e || !e.popWindow) return;
	e.popWindow = nil;
	e.popDelegate = nil;
	e.webView.autoresizingMask = NSViewNotSizable;
	settle(e);
	if (e.webView.window == note.object) [e.webView removeFromSuperview];
	qbwOnClosed(cstr(e.tabID));
}
@end

@implementation QBWEntry

- (void)observeValueForKeyPath:(NSString *)keyPath ofObject:(id)object change:(NSDictionary *)change context:(void *)context {
	reportState(self, 0);
	if (self.popWindow && [keyPath isEqualToString:@"title"]) {
		self.popWindow.title = self.webView.title.length ? self.webView.title : (self.webView.URL.absoluteString ?: @"");
	}
}

- (void)startObserving {
	if (self.observing) return;
	for (NSString *key in @[ @"URL", @"title", @"loading", @"estimatedProgress", @"canGoBack", @"canGoForward" ]) {
		[self.webView addObserver:self forKeyPath:key options:NSKeyValueObservingOptionNew context:NULL];
	}
	self.observing = YES;
}

- (void)stopObserving {
	if (!self.observing) return;
	for (NSString *key in @[ @"URL", @"title", @"loading", @"estimatedProgress", @"canGoBack", @"canGoForward" ]) {
		[self.webView removeObserver:self forKeyPath:key];
	}
	self.observing = NO;
}

// MARK: navigation

- (void)webView:(WKWebView *)webView
    decidePolicyForNavigationAction:(WKNavigationAction *)action
                    decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
	NSString *url = action.request.URL.absoluteString ?: @"";
	BOOL mainFrame = action.targetFrame == nil || action.targetFrame.isMainFrame;
	// Cmd-click on a link opens it in a new tab, like any browser.
	if (action.navigationType == WKNavigationTypeLinkActivated &&
	    (action.modifierFlags & NSEventModifierFlagCommand) != 0) {
		qbwOnOpenWindow(cstr(self.tabID), cstr(url));
		decisionHandler(WKNavigationActionPolicyCancel);
		return;
	}
	int verdict = qbwAllowNavigation(cstr(self.tabID), cstr(url), mainFrame ? 1 : 0);
	if (verdict != 1) {
		decisionHandler(WKNavigationActionPolicyCancel);
		return;
	}
	if (@available(macOS 11.3, *)) {
		if (action.shouldPerformDownload) {
			decisionHandler(WKNavigationActionPolicyDownload);
			return;
		}
	}
	decisionHandler(WKNavigationActionPolicyAllow);
}

- (void)webView:(WKWebView *)webView
    decidePolicyForNavigationResponse:(WKNavigationResponse *)navigationResponse
                      decisionHandler:(void (^)(WKNavigationResponsePolicy))decisionHandler {
	if (@available(macOS 11.3, *)) {
		if (!navigationResponse.canShowMIMEType) {
			decisionHandler(WKNavigationResponsePolicyDownload);
			return;
		}
	}
	decisionHandler(WKNavigationResponsePolicyAllow);
}

- (void)webView:(WKWebView *)webView
    navigationAction:(WKNavigationAction *)navigationAction
   didBecomeDownload:(WKDownload *)download API_AVAILABLE(macos(11.3)) {
	download.delegate = self;
}

- (void)webView:(WKWebView *)webView
    navigationResponse:(WKNavigationResponse *)navigationResponse
     didBecomeDownload:(WKDownload *)download API_AVAILABLE(macos(11.3)) {
	download.delegate = self;
}

- (void)download:(WKDownload *)download
    decideDestinationUsingResponse:(NSURLResponse *)response
                 suggestedFilename:(NSString *)suggestedFilename
                 completionHandler:(void (^)(NSURL * _Nullable destination))completionHandler API_AVAILABLE(macos(11.3)) {
	char *cpath = qbwResolveDownloadPath(cstr(suggestedFilename ?: @""));
	NSString *path = str(cpath);
	free(cpath);
	if (!path.length) {
		completionHandler(nil);
		return;
	}
	NSURL *dest = [NSURL fileURLWithPath:path isDirectory:NO];
	if (!self.downloads) self.downloads = [NSMapTable strongToStrongObjectsMapTable];
	[self.downloads setObject:dest forKey:download];
	completionHandler(dest);
}

- (void)downloadDidFinish:(WKDownload *)download API_AVAILABLE(macos(11.3)) {
	NSURL *dest = [self.downloads objectForKey:download];
	[self.downloads removeObjectForKey:download];
	NSString *path = dest.path ?: @"";
	NSString *name = path.lastPathComponent ?: @"";
	qbwOnDownload(cstr(self.tabID), cstr(name), cstr(path), cstr(@""));
}

- (void)download:(WKDownload *)download
    didFailWithError:(NSError *)error
          resumeData:(NSData *)resumeData API_AVAILABLE(macos(11.3)) {
	NSURL *dest = [self.downloads objectForKey:download];
	[self.downloads removeObjectForKey:download];
	NSString *name = dest.lastPathComponent ?: @"";
	NSString *errText = error.localizedDescription ?: @"Download failed";
	qbwOnDownload(cstr(self.tabID), cstr(name), cstr(@""), cstr(errText));
}

// The page has something of its own to show: from here on it is drawn as any
// browser would, white where it sets no background.
- (void)restoreBackground {
	NSString *url = self.webView.URL.absoluteString ?: @"";
	if (self.backgroundRestored || !url.length || [url isEqualToString:@"about:blank"]) return;
	self.backgroundRestored = YES;
	@try {
		[self.webView setValue:@YES forKey:@"drawsBackground"];
	} @catch (NSException *ex) {
	}
	// Past the page's edges, its own colour.
	if (@available(macOS 12.0, *)) {
		self.webView.underPageBackgroundColor = nil;
	}
}

- (void)webView:(WKWebView *)webView didCommitNavigation:(WKNavigation *)navigation {
	if (self.backgroundRestored) return;
	// One that is slow to finish is shown as it is, not left without a background.
	__weak QBWEntry *me = self;
	dispatch_after(dispatch_time(DISPATCH_TIME_NOW, kSlowPage), dispatch_get_main_queue(), ^{
		[me restoreBackground];
	});
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
	[self restoreBackground];
	reportState(self, 1);
}

- (void)webView:(WKWebView *)webView didFailNavigation:(WKNavigation *)navigation withError:(NSError *)error {
	[self failed:error];
}

- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
	[self failed:error];
}

- (void)failed:(NSError *)error {
	// A cancelled load (a new navigation replaced it) is not a failure, nor one
	// the app turned away or that became a download.
	BOOL replaced = [error.domain isEqualToString:NSURLErrorDomain] && error.code == NSURLErrorCancelled;
	BOOL turnedAway = [error.domain isEqualToString:@"WebKitErrorDomain"] && error.code == kFrameLoadInterrupted;
	if (replaced || turnedAway) {
		reportState(self, turnedAway ? 1 : 0);
		return;
	}
	NSURL *failingURL = error.userInfo[NSURLErrorFailingURLErrorKey];
	NSString *failing = failingURL.absoluteString ?: (self.webView.URL.absoluteString ?: @"");
	qbwOnLoadFailed(cstr(self.tabID), cstr(failing), cstr(error.localizedDescription));
	reportState(self, 1);
}

- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView {
	qbwOnLoadFailed(cstr(self.tabID), cstr(webView.URL.absoluteString), cstr(@"The page stopped responding and was reloaded."));
	[webView reload];
}

// MARK: UI

// target=_blank and window.open become a new tab in the same project.
- (WKWebView *)webView:(WKWebView *)webView
    createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration
               forNavigationAction:(WKNavigationAction *)action
                    windowFeatures:(WKWindowFeatures *)features {
	NSString *url = action.request.URL.absoluteString ?: @"";
	if (url.length) qbwOnOpenWindow(cstr(self.tabID), cstr(url));
	return nil;
}

- (void)webView:(WKWebView *)webView runJavaScriptAlertPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(void))completionHandler {
	NSAlert *alert = [NSAlert new];
	alert.messageText = webView.URL.host ?: @"";
	alert.informativeText = message ?: @"";
	[alert addButtonWithTitle:@"OK"];
	[alert runModal];
	completionHandler();
}

- (void)webView:(WKWebView *)webView runJavaScriptConfirmPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))completionHandler {
	NSAlert *alert = [NSAlert new];
	alert.messageText = webView.URL.host ?: @"";
	alert.informativeText = message ?: @"";
	[alert addButtonWithTitle:@"OK"];
	[alert addButtonWithTitle:@"Cancel"];
	completionHandler([alert runModal] == NSAlertFirstButtonReturn);
}

- (void)webView:(WKWebView *)webView runJavaScriptTextInputPanelWithPrompt:(NSString *)prompt
    defaultText:(NSString *)defaultText initiatedByFrame:(WKFrameInfo *)frame
    completionHandler:(void (^)(NSString *))completionHandler {
	NSAlert *alert = [NSAlert new];
	alert.messageText = prompt ?: @"";
	NSTextField *field = [[NSTextField alloc] initWithFrame:NSMakeRect(0, 0, 260, 24)];
	field.stringValue = defaultText ?: @"";
	alert.accessoryView = field;
	[alert addButtonWithTitle:@"OK"];
	[alert addButtonWithTitle:@"Cancel"];
	completionHandler([alert runModal] == NSAlertFirstButtonReturn ? field.stringValue : nil);
}

- (void)webView:(WKWebView *)webView runOpenPanelWithParameters:(WKOpenPanelParameters *)parameters
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSArray<NSURL *> *))completionHandler {
	NSOpenPanel *panel = [NSOpenPanel openPanel];
	panel.allowsMultipleSelection = parameters.allowsMultipleSelection;
	panel.canChooseDirectories = parameters.allowsDirectories;
	completionHandler([panel runModal] == NSModalResponseOK ? panel.URLs : nil);
}

- (void)webView:(WKWebView *)webView
    requestMediaCapturePermissionForOrigin:(WKSecurityOrigin *)origin
                          initiatedByFrame:(WKFrameInfo *)frame
                                      type:(WKMediaCaptureType)type
                           decisionHandler:(void (^)(WKPermissionDecision))decide API_AVAILABLE(macos(12.0)) {
	if (!self.mediaAsks) self.mediaAsks = [NSMutableDictionary new];
	long long askID = ++gMediaSeq;
	self.mediaAsks[@(askID)] = decide;
	qbwOnMediaRequest(cstr(self.tabID), cstr(originOf(origin)), type != WKMediaCaptureTypeMicrophone,
	                  type != WKMediaCaptureTypeCamera, askID);
}

// A page is always answered: WebKit doesn't take silence.
- (void)refuseMediaAsks {
	if (@available(macOS 12.0, *)) {
		NSArray *waiting = self.mediaAsks.allValues;
		self.mediaAsks = nil;
		for (void (^decide)(WKPermissionDecision) in waiting) decide(WKPermissionDecisionDeny);
	}
}

// MARK: messages

// Console lines, network summaries and page details from the page script
// (page world), and element picks from the agent tooling (client world). Only
// the client world is trusted: the page can post to its own handler.
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
	if (![message.body isKindOfClass:[NSString class]]) return;
	if ([message.name isEqualToString:kPasswordsHandler]) {
		// Only the password script's own world, and only a tab's top-level page.
		if (![message.world.name isEqualToString:kPasswordsWorld] || !message.frameInfo.isMainFrame) return;
		NSString *origin = originOf(message.frameInfo.securityOrigin);
		if (!origin.length) return;
		qbwOnPasswordMessage(cstr(self.tabID), cstr(origin), cstr((NSString *)message.body));
		return;
	}
	BOOL trusted = message.world != nil && message.world != [WKContentWorld pageWorld];
	qbwOnMessage(cstr(self.tabID), trusted ? 1 : 0, cstr((NSString *)message.body));
}

@end

// MARK: geometry

// Where in the window the rectangle (x, y, w, h) is that the panel measured in
// the app page's CSS pixels; vw/vh is that page's viewport, which maps onto the
// app web view's bounds whatever its zoom. AppKit's y axis points up unless
// the content view is flipped.
static NSRect placeFor(NSWindow *host, double x, double y, double w, double h, double vw, double vh) {
	NSView *content = host.contentView;
	WKWebView *app = findAppWebView(content);
	NSRect base = app ? [app convertRect:app.bounds toView:content] : content.bounds;
	double sx = vw > 0 ? base.size.width / vw : 1;
	double sy = vh > 0 ? base.size.height / vh : 1;
	double nx = base.origin.x + x * sx;
	double nw = w * sx;
	double nh = h * sy;
	double ny = content.isFlipped ? base.origin.y + y * sy : base.origin.y + base.size.height - (y + h) * sy;
	return NSMakeRect(round(nx), round(ny), round(nw), round(nh));
}

// MARK: C entry points

void QBWSetHost(void *nsWindow) {
	NSWindow *w = (__bridge NSWindow *)nsWindow;
	dispatch_async(dispatch_get_main_queue(), ^{
		static QBWHostWatch *watch;
		if (!watch) watch = [QBWHostWatch new];
		if (gHost == w) return;
		[gHost removeObserver:watch forKeyPath:@"visible"];
		gHost = w;
		[w addObserver:watch forKeyPath:@"visible" options:0 context:NULL];
	});
}

void QBWCreate(const char *tabID, const char *url, const char *userScript, const char *ownScript, const char *userAgent) {
	NSString *tid = str(tabID), *u = str(url), *script = str(userScript), *own = str(ownScript), *ua = str(userAgent);
	dispatch_async(dispatch_get_main_queue(), ^{
		if (!gEntries) gEntries = [NSMutableDictionary new];
		if (gEntries[tid]) return;
		QBWEntry *e = [QBWEntry new];
		e.tabID = tid;

		WKWebViewConfiguration *config = [WKWebViewConfiguration new];
		config.websiteDataStore = [WKWebsiteDataStore defaultDataStore];
		if (@available(macOS 15.4, *)) {
			config.webExtensionController = sharedExtController();
		}
		config.preferences.javaScriptCanOpenWindowsAutomatically = YES;
		@try {
			[config.preferences setValue:@YES forKey:@"developerExtrasEnabled"];
		} @catch (NSException *ex) {
		}
		if (@available(macOS 12.3, *)) {
			config.preferences.elementFullscreenEnabled = YES;
		}
		WKUserContentController *ucc = [WKUserContentController new];
		[ucc addScriptMessageHandler:e contentWorld:[WKContentWorld pageWorld] name:kHandlerName];
		[ucc addScriptMessageHandler:e contentWorld:[WKContentWorld defaultClientWorld] name:kHandlerName];
		if (gPasswordScript.length) {
			[ucc addScriptMessageHandler:e contentWorld:passwordsWorld() name:kPasswordsHandler];
			WKUserScript *ps = [[WKUserScript alloc] initWithSource:gPasswordScript
			                                          injectionTime:WKUserScriptInjectionTimeAtDocumentEnd
			                                       forMainFrameOnly:YES
			                                         inContentWorld:passwordsWorld()];
			[ucc addUserScript:ps];
		}
		if (script.length) {
			WKUserScript *us = [[WKUserScript alloc] initWithSource:script
			                                          injectionTime:WKUserScriptInjectionTimeAtDocumentStart
			                                       forMainFrameOnly:YES
			                                           inContentWorld:[WKContentWorld pageWorld]];
			[ucc addUserScript:us];
		}
		if (own.length) {
			WKUserScript *os = [[WKUserScript alloc] initWithSource:own
			                                          injectionTime:WKUserScriptInjectionTimeAtDocumentStart
			                                       forMainFrameOnly:YES
			                                         inContentWorld:[WKContentWorld defaultClientWorld]];
			[ucc addUserScript:os];
		}
		config.userContentController = ucc;

		WKWebView *wv = [[WKWebView alloc] initWithFrame:NSMakeRect(0, 0, 1024, 768) configuration:config];
		// Stay transparent until the first real page finishes loading so opening a
		// browser tab in dark theme shows the dark host instead of a white flash.
		@try {
			[wv setValue:@NO forKey:@"drawsBackground"];
		} @catch (NSException *ex) {
		}
		if (@available(macOS 12.0, *)) {
			wv.underPageBackgroundColor = [NSColor clearColor];
		}
		wv.navigationDelegate = e;
		wv.UIDelegate = e;
		wv.allowsBackForwardNavigationGestures = YES;
		wv.allowsMagnification = YES;
		wv.hidden = YES;
		if (ua.length) wv.customUserAgent = ua;
		if (@available(macOS 13.3, *)) {
			wv.inspectable = YES;
		}
		e.webView = wv;
		[e startObserving];
		gEntries[tid] = e;

		NSWindow *host = gHost;
		if (host) [host.contentView addSubview:wv];

		NSURL *target = [NSURL URLWithString:u];
		if (target) {
			if (target.isFileURL) {
				[wv loadFileURL:target allowingReadAccessToURL:[target URLByDeletingLastPathComponent]];
			} else {
				[wv loadRequest:[NSURLRequest requestWithURL:target]];
			}
		}
	});
}

void QBWShow(const char *tabID, const char *paneID, double x, double y, double w, double h, double vw, double vh) {
	NSString *tid = str(tabID), *pid = str(paneID);
	dispatch_async(dispatch_get_main_queue(), ^{
		NSWindow *host = gHost;
		QBWEntry *e = entryFor(tid);
		if (!host || !e) return;
		if (e.popWindow || w < 1 || h < 1) return;
		e.paneID = pid;
		e.place = placeFor(host, x, y, w, h, vw, vh);
		e.onShow = YES;
		// Show the new page first, then hide any previous page belonging to
		// the same pane in the same main-thread pass so switching tabs never
		// flashes both or leaves the old page over the new one.
		settle(e);
		if (pid.length) {
			for (QBWEntry *other in gEntries.allValues) {
				if (other != e && !other.popWindow && other.onShow && [other.paneID isEqualToString:pid]) {
					setOnShow(other, NO);
				}
			}
		}
	});
}

void QBWHide(const char *tabID) {
	NSString *tid = str(tabID);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (e && !e.popWindow) setOnShow(e, NO);
	});
}

void QBWHideAll(void) {
	dispatch_async(dispatch_get_main_queue(), ^{
		for (QBWEntry *e in gEntries.allValues) {
			if (!e.popWindow) setOnShow(e, NO);
		}
	});
}

void QBWHold(const char *tabID, bool held) {
	NSString *tid = str(tabID);
	BOOL on = held;
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (!e || e.held == on) return;
		e.held = on;
		settle(e);
	});
}

void QBWLoad(const char *tabID, const char *url) {
	NSString *tid = str(tabID), *u = str(url);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		NSURL *target = [NSURL URLWithString:u];
		if (!e || !target) return;
		if (target.isFileURL) {
			[e.webView loadFileURL:target allowingReadAccessToURL:[target URLByDeletingLastPathComponent]];
		} else {
			[e.webView loadRequest:[NSURLRequest requestWithURL:target]];
		}
	});
}

void QBWCommand(const char *tabID, int cmd) {
	NSString *tid = str(tabID);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (!e) return;
		switch (cmd) {
			case 0: [e.webView goBack]; break;
			case 1: [e.webView goForward]; break;
			case 2: [e.webView reload]; break;
			case 3: [e.webView stopLoading]; reportState(e, 1); break;
			case 4: [e.webView reloadFromOrigin]; break;
		}
	});
}

void QBWDestroy(const char *tabID) {
	NSString *tid = str(tabID);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (!e) return;
		[gEntries removeObjectForKey:tid];
		[e stopObserving];
		[e refuseMediaAsks];
		if (@available(macOS 11.3, *)) {
			[e.downloads removeAllObjects];
			e.downloads = nil;
		}
		NSWindow *pop = e.popWindow;
		e.popWindow = nil;
		e.popDelegate = nil;
		pop.delegate = nil;
		[pop close];
		[e.webView stopLoading];
		[e.webView.configuration.userContentController removeAllScriptMessageHandlers];
		e.webView.navigationDelegate = nil;
		e.webView.UIDelegate = nil;
		[e.webView removeFromSuperview];
		e.webView = nil;
		clearStage();
	});
}

void QBWAnswerMedia(const char *tabID, long long askID, bool allow) {
	NSString *tid = str(tabID);
	BOOL yes = allow;
	dispatch_async(dispatch_get_main_queue(), ^{
		if (@available(macOS 12.0, *)) {
			QBWEntry *e = entryFor(tid);
			void (^decide)(WKPermissionDecision) = e.mediaAsks[@(askID)];
			if (!decide) return;
			[e.mediaAsks removeObjectForKey:@(askID)];
			decide(yes ? WKPermissionDecisionGrant : WKPermissionDecisionDeny);
		}
	});
}

void QBWSetPasswordScript(const char *js) {
	NSString *source = str(js);
	dispatch_async(dispatch_get_main_queue(), ^{
		gPasswordScript = source;
	});
}

void QBWPasswordEval(const char *tabID, const char *js) {
	NSString *tid = str(tabID), *source = str(js);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (!e) return;
		[e.webView evaluateJavaScript:source inFrame:nil inContentWorld:passwordsWorld() completionHandler:nil];
	});
}

void QBWEval(const char *tabID, const char *js, bool pageWorld, long long callID) {
	NSString *tid = str(tabID), *source = str(js);
	BOOL inPage = pageWorld;
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (!e) {
			qbwOnResult(callID, cstr(@""), cstr(@"No page for that tab."));
			return;
		}
		WKContentWorld *world = inPage ? [WKContentWorld pageWorld] : [WKContentWorld defaultClientWorld];
		[e.webView callAsyncJavaScript:source
		                     arguments:nil
		                       inFrame:nil
		                inContentWorld:world
		             completionHandler:^(id result, NSError *error) {
			if (error) {
				NSString *msg = error.userInfo[@"WKJavaScriptExceptionMessage"] ?: error.localizedDescription;
				qbwOnResult(callID, cstr(@""), cstr(msg ?: @"JavaScript error"));
				return;
			}
			NSString *out = [result isKindOfClass:[NSString class]] ? (NSString *)result : @"null";
			qbwOnResult(callID, cstr(out), cstr(@""));
		}];
	});
}

static void writePNG(NSBitmapImageRep *rep, NSString *path, long long callID) {
	NSData *png = [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
	if (![png writeToFile:path atomically:YES]) {
		qbwOnResult(callID, cstr(@""), cstr(@"Couldn't save the screenshot."));
		return;
	}
	qbwOnResult(callID, cstr(path), cstr(@""));
}

static void writeSnapshot(QBWEntry *e, NSString *path, NSRect clip, long long callID) {
	// Let go of once, answer or not.
	__block BOOL posed = YES;
	void (^done)(void) = ^{
		if (!posed) return;
		posed = NO;
		e.posing--;
		settle(e);
	};
	if (!e.webView) {
		done();
		qbwOnResult(callID, cstr(@""), cstr(@"No page for that tab."));
		return;
	}
	dispatch_after(dispatch_time(DISPATCH_TIME_NOW, kLongestPose), dispatch_get_main_queue(), done);
	WKSnapshotConfiguration *config = [WKSnapshotConfiguration new];
	if (clip.size.width >= 1 && clip.size.height >= 1) config.rect = clip;
	[e.webView takeSnapshotWithConfiguration:config completionHandler:^(NSImage *image, NSError *error) {
		done();
		if (error || !image) {
			qbwOnResult(callID, cstr(@""), cstr(error.localizedDescription ?: @"Couldn't capture the page."));
			return;
		}
		CGImageRef cg = [image CGImageForProposedRect:NULL context:nil hints:nil];
		if (!cg) {
			qbwOnResult(callID, cstr(@""), cstr(@"Couldn't capture the page."));
			return;
		}
		writePNG([[NSBitmapImageRep alloc] initWithCGImage:cg], path, callID);
	}];
}

void QBWSnapshot(const char *tabID, const char *path, double x, double y, double w, double h, long long callID) {
	NSString *tid = str(tabID), *p = str(path);
	NSRect clip = NSMakeRect(x, y, w, h);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (!e) {
			qbwOnResult(callID, cstr(@""), cstr(@"No page for that tab."));
			return;
		}
		// A page that isn't being drawn has nothing to picture: it gets a moment to.
		BOOL drawn = e.held || (!e.webView.hidden && (e.webView.window.occlusionState & NSWindowOcclusionStateVisible));
		e.posing++;
		settle(e);
		dispatch_after(dispatch_time(DISPATCH_TIME_NOW, drawn ? 0 : (int64_t)(200 * NSEC_PER_MSEC)), dispatch_get_main_queue(), ^{
			writeSnapshot(e, p, clip, callID);
		});
	});
}

// The tallest picture of a whole page; a longer one is scaled down to it.
static const CGFloat kMaxPicture = 16000;

// A picture of the view ends at its edge, so the whole page is drawn as one
// long PDF page first.
void QBWSnapshotAll(const char *tabID, const char *path, long long callID) {
	NSString *tid = str(tabID), *p = str(path);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (!e) {
			qbwOnResult(callID, cstr(@""), cstr(@"No page for that tab."));
			return;
		}
		[e.webView createPDFWithConfiguration:[WKPDFConfiguration new] completionHandler:^(NSData *data, NSError *error) {
			NSPDFImageRep *pdf = data ? [NSPDFImageRep imageRepWithData:data] : nil;
			NSSize size = pdf.bounds.size;
			if (!pdf || size.width < 1 || size.height < 1) {
				qbwOnResult(callID, cstr(@""), cstr(error.localizedDescription ?: @"Couldn't capture the page."));
				return;
			}
			CGFloat scale = e.webView.window.backingScaleFactor ?: 2;
			scale = MIN(scale, kMaxPicture / MAX(size.width, size.height));
			NSRect box = NSMakeRect(0, 0, floor(size.width * scale), floor(size.height * scale));
			NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL
			                                                                pixelsWide:box.size.width
			                                                                pixelsHigh:box.size.height
			                                                             bitsPerSample:8
			                                                           samplesPerPixel:4
			                                                                  hasAlpha:YES
			                                                                  isPlanar:NO
			                                                            colorSpaceName:NSDeviceRGBColorSpace
			                                                               bytesPerRow:0
			                                                              bitsPerPixel:0];
			NSGraphicsContext *context = rep ? [NSGraphicsContext graphicsContextWithBitmapImageRep:rep] : nil;
			if (!context) {
				qbwOnResult(callID, cstr(@""), cstr(@"Couldn't capture the page."));
				return;
			}
			[NSGraphicsContext saveGraphicsState];
			NSGraphicsContext.currentContext = context;
			[NSColor.whiteColor set];
			NSRectFill(box);
			[pdf drawInRect:box];
			[NSGraphicsContext restoreGraphicsState];
			writePNG(rep, p, callID);
		}];
	});
}

void QBWSize(const char *tabID, double w, double h) {
	NSString *tid = str(tabID);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (e && !e.popWindow && !e.onShow) [e.webView setFrameSize:NSMakeSize(w, h)];
	});
}

void QBWShowAgent(const char *tabID, const char *viewJSON) {
	NSString *tid = str(tabID), *json = str(viewJSON);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (!e) return;
		NSData *data = [json dataUsingEncoding:NSUTF8StringEncoding];
		NSDictionary *view = data.length ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
		if (![view isKindOfClass:[NSDictionary class]]) {
			[e.agentView leave];
			e.agentView = nil;
			return;
		}
		if (!e.agentView) e.agentView = [QBWAgentView over:e.webView];
		[e.agentView draw:view];
	});
}

void QBWFind(const char *tabID, const char *text, bool backwards, long long callID) {
	NSString *tid = str(tabID), *t = str(text);
	BOOL back = backwards;
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (!e || t.length == 0) {
			qbwOnResult(callID, cstr(@"false"), cstr(@""));
			return;
		}
		WKFindConfiguration *config = [WKFindConfiguration new];
		config.backwards = back;
		config.wraps = YES;
		config.caseSensitive = NO;
		[e.webView findString:t withConfiguration:config completionHandler:^(WKFindResult *result) {
			qbwOnResult(callID, cstr(result.matchFound ? @"true" : @"false"), cstr(@""));
		}];
	});
}

void QBWSetZoom(const char *tabID, double zoom) {
	NSString *tid = str(tabID);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (e) e.webView.pageZoom = zoom;
	});
}

void QBWSetUserAgent(const char *tabID, const char *ua) {
	NSString *tid = str(tabID), *agent = str(ua);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (e) e.webView.customUserAgent = agent.length ? agent : nil;
	});
}

// Move the live view into a window of its own; the page keeps its state.
void QBWPopOut(const char *tabID, const char *title) {
	NSString *tid = str(tabID), *t = str(title);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (!e) return;
		if (e.popWindow) {
			[e.popWindow makeKeyAndOrderFront:nil];
			return;
		}
		NSWindow *host = gHost;
		NSRect frame = NSMakeRect(0, 0, 1100, 760);
		NSWindow *win = [[NSWindow alloc] initWithContentRect:frame
		                                            styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
		                                                      NSWindowStyleMaskResizable | NSWindowStyleMaskMiniaturizable
		                                              backing:NSBackingStoreBuffered
		                                                defer:NO];
		win.releasedWhenClosed = NO;
		win.title = t.length ? t : @"Browser";
		win.minSize = NSMakeSize(360, 280);
		if (host) {
			win.appearance = host.effectiveAppearance;
			win.backgroundColor = host.backgroundColor;
			NSRect hf = host.frame;
			[win setFrameOrigin:NSMakePoint(NSMinX(hf) + 40, NSMaxY(hf) - NSHeight(win.frame) - 60)];
		} else {
			[win center];
		}
		QBWPopWindowDelegate *delegate = [QBWPopWindowDelegate new];
		delegate.entry = e;
		win.delegate = delegate;
		e.popDelegate = delegate;
		e.popWindow = win;

		WKWebView *wv = e.webView;
		e.onShow = NO;
		moveTo(wv, win.contentView, win.contentView.bounds);
		wv.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
		wv.hidden = NO;
		clearStage();
		[win makeKeyAndOrderFront:nil];
	});
}

// Close the tab's own window; its delegate puts the view back in the app.
void QBWDock(const char *tabID) {
	NSString *tid = str(tabID);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (e && e.popWindow) [e.popWindow close];
	});
}

// MARK: cookies and WebExtensions

static NSString *jsonString(NSDictionary *dict) {
	NSData *data = [NSJSONSerialization dataWithJSONObject:dict options:0 error:nil];
	return data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : @"{}";
}

static NSString *bareHost(NSString *domain) {
	if (!domain) return @"";
	return [domain hasPrefix:@"."] ? [domain substringFromIndex:1].lowercaseString : domain.lowercaseString;
}

void QBWSetCookies(const char *cookiesJSON, long long callID) {
	NSString *raw = str(cookiesJSON);
	dispatch_async(dispatch_get_main_queue(), ^{
		NSData *data = [raw dataUsingEncoding:NSUTF8StringEncoding];
		NSError *parseErr = nil;
		id obj = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:&parseErr] : nil;
		if (![obj isKindOfClass:[NSArray class]]) {
			qbwOnResult(callID, cstr(@""), cstr(parseErr.localizedDescription ?: @"Invalid cookie payload."));
			return;
		}
		NSArray *list = (NSArray *)obj;
		NSMutableArray<NSHTTPCookie *> *cookies = [NSMutableArray arrayWithCapacity:list.count];
		NSMutableSet<NSString *> *importedHosts = [NSMutableSet new];
		NSMutableSet<NSString *> *incomingKeys = [NSMutableSet new];
		__block NSInteger skipped = 0;

		for (id item in list) {
			if (![item isKindOfClass:[NSDictionary class]]) {
				skipped++;
				continue;
			}
			NSDictionary *d = (NSDictionary *)item;
			NSString *name = [d[@"name"] isKindOfClass:[NSString class]] ? d[@"name"] : @"";
			NSString *value = [d[@"value"] isKindOfClass:[NSString class]] ? d[@"value"] : @"";
			NSString *domain = [d[@"domain"] isKindOfClass:[NSString class]] ? d[@"domain"] : @"";
			NSString *path = [d[@"path"] isKindOfClass:[NSString class]] && [d[@"path"] length] ? d[@"path"] : @"/";
			if (!name.length || !domain.length) {
				skipped++;
				continue;
			}
			NSMutableDictionary<NSHTTPCookiePropertyKey, id> *props = [NSMutableDictionary new];
			props[NSHTTPCookieName] = name;
			props[NSHTTPCookieValue] = value;
			props[NSHTTPCookieDomain] = domain;
			props[NSHTTPCookiePath] = path;
			if ([d[@"secure"] boolValue]) {
				props[NSHTTPCookieSecure] = @"TRUE";
			}
			if ([d[@"httpOnly"] boolValue]) {
				props[@"HttpOnly"] = @"TRUE";
			}
			if ([d[@"hasExpires"] boolValue]) {
				double exp = [d[@"expiresSec"] doubleValue];
				if (exp > 0) {
					props[NSHTTPCookieExpires] = [NSDate dateWithTimeIntervalSince1970:exp];
				}
			}
			if (@available(macOS 10.15, *)) {
				NSString *ss = [d[@"sameSite"] isKindOfClass:[NSString class]] ? d[@"sameSite"] : @"";
				if ([ss isEqualToString:@"lax"]) {
					props[NSHTTPCookieSameSitePolicy] = NSHTTPCookieSameSiteLax;
				} else if ([ss isEqualToString:@"strict"]) {
					props[NSHTTPCookieSameSitePolicy] = NSHTTPCookieSameSiteStrict;
				}
			}
			NSHTTPCookie *cookie = [NSHTTPCookie cookieWithProperties:props];
			if (!cookie) {
				skipped++;
				continue;
			}
			[cookies addObject:cookie];
			NSString *host = bareHost(domain);
			[importedHosts addObject:host];
			[incomingKeys addObject:[NSString stringWithFormat:@"%@\n%@\n%@", name, host, path]];
		}

		WKHTTPCookieStore *store = [WKWebsiteDataStore defaultDataStore].httpCookieStore;
		[store getAllCookies:^(NSArray<NSHTTPCookie *> *existingCookies) {
			dispatch_group_t removeGroup = dispatch_group_create();
			for (NSHTTPCookie *existing in existingCookies) {
				NSString *host = bareHost(existing.domain);
				if (![importedHosts containsObject:host]) continue;
				NSString *k = [NSString stringWithFormat:@"%@\n%@\n%@", existing.name ?: @"", host, existing.path ?: @"/"];
				if ([incomingKeys containsObject:k]) continue;
				dispatch_group_enter(removeGroup);
				[store deleteCookie:existing completionHandler:^{
					dispatch_group_leave(removeGroup);
				}];
			}
			dispatch_group_notify(removeGroup, dispatch_get_main_queue(), ^{
				dispatch_group_t setGroup = dispatch_group_create();
				NSInteger imported = cookies.count;
				for (NSHTTPCookie *c in cookies) {
					dispatch_group_enter(setGroup);
					[store setCookie:c completionHandler:^{
						dispatch_group_leave(setGroup);
					}];
				}
				dispatch_group_notify(setGroup, dispatch_get_main_queue(), ^{
					NSString *res = jsonString(@{ @"imported": @(imported), @"skipped": @(skipped) });
					qbwOnResult(callID, cstr(res), cstr(@""));
				});
			});
		}];
	});
}

void QBWClearSiteData(const char *host, long long callID) {
	NSString *targetHost = bareHost(str(host));
	dispatch_async(dispatch_get_main_queue(), ^{
		WKWebsiteDataStore *store = [WKWebsiteDataStore defaultDataStore];
		NSSet<NSString *> *types = [WKWebsiteDataStore allWebsiteDataTypes];
		if (!targetHost.length) {
			[store removeDataOfTypes:types modifiedSince:[NSDate distantPast] completionHandler:^{
				qbwOnResult(callID, cstr(@"ok"), cstr(@""));
			}];
			return;
		}
		[store fetchDataRecordsOfTypes:types completionHandler:^(NSArray<WKWebsiteDataRecord *> *records) {
			NSMutableArray<WKWebsiteDataRecord *> *matched = [NSMutableArray new];
			NSString *dotTarget = [@"." stringByAppendingString:targetHost];
			for (WKWebsiteDataRecord *rec in records) {
				NSString *name = bareHost(rec.displayName);
				if (!name.length) continue;
				if ([name isEqualToString:targetHost] ||
				    [targetHost hasSuffix:[@"." stringByAppendingString:name]] ||
				    [name hasSuffix:dotTarget]) {
					[matched addObject:rec];
				}
			}
			WKHTTPCookieStore *cookieStore = store.httpCookieStore;
			[cookieStore getAllCookies:^(NSArray<NSHTTPCookie *> *cookies) {
				dispatch_group_t g = dispatch_group_create();
				for (NSHTTPCookie *c in cookies) {
					NSString *ch = bareHost(c.domain);
					if (!ch.length) continue;
					if ([ch isEqualToString:targetHost] ||
					    [targetHost hasSuffix:[@"." stringByAppendingString:ch]] ||
					    [ch hasSuffix:dotTarget]) {
						dispatch_group_enter(g);
						[cookieStore deleteCookie:c completionHandler:^{
							dispatch_group_leave(g);
						}];
					}
				}
				if (matched.count > 0) {
					dispatch_group_enter(g);
					[store removeDataOfTypes:types forDataRecords:matched completionHandler:^{
						dispatch_group_leave(g);
					}];
				}
				dispatch_group_notify(g, dispatch_get_main_queue(), ^{
					qbwOnResult(callID, cstr(@"ok"), cstr(@""));
				});
			}];
		}];
	});
}

bool QBWExtensionsSupported(void) {
	if (@available(macOS 15.4, *)) {
		return true;
	}
	return false;
}

void QBWLoadExtension(const char *key, const char *dirPath, const char *uniqueID, long long callID) {
	NSString *k = str(key), *dir = str(dirPath), *uid = str(uniqueID);
	dispatch_async(dispatch_get_main_queue(), ^{
		if (@available(macOS 15.4, *)) {
			if (!gExtContexts) gExtContexts = [NSMutableDictionary new];
			WKWebExtensionController *controller = sharedExtController();
			WKWebExtensionContext *prev = (WKWebExtensionContext *)gExtContexts[k];
			if (prev) {
				[controller unloadExtensionContext:prev error:nil];
				[gExtContexts removeObjectForKey:k];
			}
			NSURL *dirURL = [NSURL fileURLWithPath:dir isDirectory:YES];
			[WKWebExtension extensionWithResourceBaseURL:dirURL completionHandler:^(WKWebExtension *ext, NSError *err) {
				if (err || !ext) {
					qbwOnResult(callID, cstr(@""), cstr(err.localizedDescription ?: @"Couldn't load that extension."));
					return;
				}
				WKWebExtensionContext *ctx = [WKWebExtensionContext contextForExtension:ext];
				if (uid.length) {
					ctx.uniqueIdentifier = uid;
				}
				ctx.inspectable = YES;
				NSDate *forever = [NSDate distantFuture];
				NSMutableDictionary<WKWebExtensionPermission, NSDate *> *perms = [NSMutableDictionary new];
				for (WKWebExtensionPermission p in ext.requestedPermissions) {
					perms[p] = forever;
				}
				ctx.grantedPermissions = perms;

				NSMutableDictionary<WKWebExtensionMatchPattern *, NSDate *> *patterns = [NSMutableDictionary new];
				for (WKWebExtensionMatchPattern *pat in ext.requestedPermissionMatchPatterns) {
					patterns[pat] = forever;
				}
				for (WKWebExtensionMatchPattern *pat in ext.allRequestedMatchPatterns) {
					patterns[pat] = forever;
				}
				ctx.grantedPermissionMatchPatterns = patterns;

				NSError *loadErr = nil;
				if (![controller loadExtensionContext:ctx error:&loadErr]) {
					qbwOnResult(callID, cstr(@""), cstr(loadErr.localizedDescription ?: @"Couldn't start that extension."));
					return;
				}
				gExtContexts[k] = ctx;
				NSString *res = jsonString(@{
					@"id": ctx.uniqueIdentifier ?: @"",
					@"baseUrl": ctx.baseURL.absoluteString ?: @"",
					@"optionsUrl": ctx.optionsPageURL.absoluteString ?: @"",
				});
				qbwOnResult(callID, cstr(res), cstr(@""));
			}];
			return;
		}
		qbwOnResult(callID, cstr(@""), cstr(@"Browser extensions require macOS 15.4 or newer."));
	});
}

void QBWUnloadExtension(const char *key) {
	NSString *k = str(key);
	dispatch_async(dispatch_get_main_queue(), ^{
		if (@available(macOS 15.4, *)) {
			if (!gExtContexts) return;
			WKWebExtensionContext *ctx = (WKWebExtensionContext *)gExtContexts[k];
			if (ctx) {
				[sharedExtController() unloadExtensionContext:ctx error:nil];
				[gExtContexts removeObjectForKey:k];
			}
			if (gExtWindows) {
				NSArray<NSString *> *allKeys = [gExtWindows.allKeys copy];
				NSString *prefix = [k stringByAppendingString:@":"];
				for (NSString *wk in allKeys) {
					if ([wk hasPrefix:prefix]) {
						NSWindow *w = gExtWindows[wk];
						[gExtWindows removeObjectForKey:wk];
						[w close];
					}
				}
			}
		}
	});
}

void QBWOpenExtensionPage(const char *key, const char *pageURL, const char *title, long long callID) {
	NSString *k = str(key), *u = str(pageURL), *t = str(title);
	dispatch_async(dispatch_get_main_queue(), ^{
		if (@available(macOS 15.4, *)) {
			WKWebExtensionContext *ctx = gExtContexts ? (WKWebExtensionContext *)gExtContexts[k] : nil;
			if (!ctx) {
				qbwOnResult(callID, cstr(@""), cstr(@"That extension isn't running."));
				return;
			}
			NSURL *target = [NSURL URLWithString:u];
			if (!target) {
				qbwOnResult(callID, cstr(@""), cstr(@"Invalid extension page address."));
				return;
			}
			if (!gExtWindows) gExtWindows = [NSMutableDictionary new];
			NSString *winKey = [NSString stringWithFormat:@"%@:%@", k, u];
			NSWindow *existing = gExtWindows[winKey];
			if (existing) {
				[existing makeKeyAndOrderFront:nil];
				qbwOnResult(callID, cstr(@"ok"), cstr(@""));
				return;
			}
			WKWebViewConfiguration *cfg = ctx.webViewConfiguration;
			if (!cfg) {
				qbwOnResult(callID, cstr(@""), cstr(@"Couldn't open that extension page."));
				return;
			}
			NSRect frame = NSMakeRect(0, 0, 520, 620);
			NSWindow *win = [[NSWindow alloc] initWithContentRect:frame
			                                            styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
			                                                      NSWindowStyleMaskResizable
			                                              backing:NSBackingStoreBuffered
			                                                defer:NO];
			win.releasedWhenClosed = NO;
			win.title = t.length ? t : @"Extension";
			win.minSize = NSMakeSize(320, 240);
			if (gHost) {
				NSRect hf = gHost.frame;
				[win setFrameOrigin:NSMakePoint(NSMaxX(hf) - NSWidth(win.frame) - 48, NSMaxY(hf) - NSHeight(win.frame) - 72)];
			} else {
				[win center];
			}
			QBWExtWindowDelegate *del = [QBWExtWindowDelegate new];
			del.windowKey = winKey;
			win.delegate = del;
			// Keep delegate alive alongside the window via associated object.
			objc_setAssociatedObject(win, "qbwExtDelegate", del, OBJC_ASSOCIATION_RETAIN_NONATOMIC);

			WKWebView *wv = [[WKWebView alloc] initWithFrame:win.contentView.bounds configuration:cfg];
			wv.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
			if (@available(macOS 13.3, *)) {
				wv.inspectable = YES;
			}
			[win.contentView addSubview:wv];
			[wv loadRequest:[NSURLRequest requestWithURL:target]];
			gExtWindows[winKey] = win;
			[win makeKeyAndOrderFront:nil];
			qbwOnResult(callID, cstr(@"ok"), cstr(@""));
			return;
		}
		qbwOnResult(callID, cstr(@""), cstr(@"Browser extensions require macOS 15.4 or newer."));
	});
}

// MARK: Web Inspector (DevTools)

static void toggleWebViewInspector(WKWebView *wv, BOOL forceOpen) {
	if (!wv) return;
	@try {
		[wv.configuration.preferences setValue:@YES forKey:@"developerExtrasEnabled"];
		if (@available(macOS 13.3, *)) {
			wv.inspectable = YES;
		}
		SEL inspSel = NSSelectorFromString(@"_inspector");
		if (![wv respondsToSelector:inspSel]) return;
		id inspector = ((id (*)(id, SEL))objc_msgSend)(wv, inspSel);
		if (!inspector) return;
		SEL isVisibleSel = NSSelectorFromString(@"isVisible");
		SEL closeSel = NSSelectorFromString(@"close");
		SEL showSel = NSSelectorFromString(@"show");
		BOOL visible = NO;
		if (!forceOpen && [inspector respondsToSelector:isVisibleSel]) {
			visible = ((BOOL (*)(id, SEL))objc_msgSend)(inspector, isVisibleSel);
		}
		if (visible && [inspector respondsToSelector:closeSel]) {
			((void (*)(id, SEL))objc_msgSend)(inspector, closeSel);
		} else if ([inspector respondsToSelector:showSel]) {
			((void (*)(id, SEL))objc_msgSend)(inspector, showSel);
		}
	} @catch (NSException *ex) {
		// Ignore when the platform WebKit build does not expose _inspector.
	}
}

void QBWOpenDevTools(const char *tabID) {
	NSString *tid = str(tabID);
	dispatch_async(dispatch_get_main_queue(), ^{
		QBWEntry *e = entryFor(tid);
		if (!e || !e.webView) return;
		// When triggered from the browser overflow menu, wait briefly for the
		// menu to dismiss and the native view to re-appear before opening.
		if (!e.onShow && !e.popWindow) {
			dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(120 * NSEC_PER_MSEC)), dispatch_get_main_queue(), ^{
				QBWEntry *later = entryFor(tid);
				if (later && later.webView) toggleWebViewInspector(later.webView, YES);
			});
			return;
		}
		toggleWebViewInspector(e.webView, NO);
	});
}

void QBWToggleAppDevTools(void *nsWindow) {
	NSWindow *win = nsWindow ? (__bridge NSWindow *)nsWindow : nil;
	dispatch_async(dispatch_get_main_queue(), ^{
		NSWindow *target = win ?: gHost;
		if (!target || !target.contentView) return;
		WKWebView *app = findAppWebView(target.contentView);
		if (!app) return;
		toggleWebViewInspector(app, NO);
	});
}
