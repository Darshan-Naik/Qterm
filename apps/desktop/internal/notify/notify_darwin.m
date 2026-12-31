// Notify / dock helpers. Kept out of the Go //export preamble because cgo
// copies that preamble into two C files and duplicate symbols fail the
// Wails macOS link (see cmd/cgo: definitions vs declarations).
#import <Cocoa/Cocoa.h>
#import <UserNotifications/UserNotifications.h>
#include <stdlib.h>
#include <string.h>

extern void qtermNotifyActivated(char *sessionID);
extern void qtermNotifyAnswered(char *sessionID, char *approvalID, char *decision);
extern void qtermAppActiveChanged(void);

@interface QtermNotifyDelegate : NSObject <UNUserNotificationCenterDelegate>
@end

static NSString *const QtermNotifyCategory = @"qterm.session";
// An approval's banner is answered without opening the app: these are what each
// kind offers (Answers in notify.go).
static NSString *const QtermApprovalCategory = @"qterm.approval";
static NSString *const QtermApprovalAlwaysCategory = @"qterm.approval.always";
static NSString *const QtermApprovalOpenCategory = @"qterm.approval.open";
static NSString *const QtermActionAllow = @"qterm.allow";
static NSString *const QtermActionAlways = @"qterm.allow-always";
static NSString *const QtermActionDeny = @"qterm.deny";

static UNNotificationCategory *qtermCategory(NSString *identifier, NSArray<UNNotificationAction *> *actions) {
	return [UNNotificationCategory categoryWithIdentifier:identifier
	                                              actions:actions
	                                    intentIdentifiers:@[]
	                                              options:UNNotificationCategoryOptionNone];
}
static QtermNotifyDelegate *qtermNotifyDelegate = nil;
static id qtermBecameActiveObs = nil;
static id qtermResignActiveObs = nil;
static int qtermBadgeCount = 0;
// Cached on the main-queue observers. Never read [NSApp isActive] via
// dispatch_sync: a notification click can already be on main inside cgo,
// and a bounced goroutine that syncs back deadlocks and looks like a crash.
static int qtermAppActive = 1;
// wails3 `dev` launches the bare binary under .wails/dev/... rather than
// Contents/MacOS inside qterm.app. On modern macOS that makes
// UNUserNotificationCenter abort (bundleProxyForCurrentProcess is nil).
static BOOL qtermUNAvailable = NO;

// True when NSBundle looks like a real .app (Info.plist + identifier).
static BOOL qtermLooksLikeAppBundle(void) {
	NSBundle *b = [NSBundle mainBundle];
	if (b == nil) {
		return NO;
	}
	NSString *path = b.bundlePath;
	if (path.length == 0 || ![path.pathExtension isEqualToString:@"app"]) {
		return NO;
	}
	return b.bundleIdentifier.length > 0;
}

static UNUserNotificationCenter *qtermNotificationCenter(void) {
	if (!qtermUNAvailable) {
		return nil;
	}
	@try {
		return [UNUserNotificationCenter currentNotificationCenter];
	} @catch (NSException *ex) {
		(void)ex;
		qtermUNAvailable = NO;
		return nil;
	}
}

@implementation QtermNotifyDelegate
- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completionHandler {
	UNNotificationPresentationOptions opts = UNNotificationPresentationOptionList | UNNotificationPresentationOptionBadge;
	if (notification.request.content.sound != nil) {
		opts |= UNNotificationPresentationOptionSound;
	}
	if (@available(macOS 11.0, *)) {
		opts |= UNNotificationPresentationOptionBanner;
	}
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
	opts |= UNNotificationPresentationOptionAlert;
#pragma clang diagnostic pop
	completionHandler(opts);
}
- (void)userNotificationCenter:(UNUserNotificationCenter *)center
didReceiveNotificationResponse:(UNNotificationResponse *)response
         withCompletionHandler:(void (^)(void))completionHandler {
	NSString *sid = response.notification.request.content.userInfo[@"sessionId"];
	NSString *aid = response.notification.request.content.userInfo[@"approvalId"];
	NSString *action = response.actionIdentifier;
	const char *decision = [action isEqualToString:QtermActionAllow] ? "allow"
	    : [action isEqualToString:QtermActionAlways] ? "allow-always"
	    : [action isEqualToString:QtermActionDeny] ? "deny" : NULL;
	if (decision != NULL && sid.length > 0 && aid.length > 0) {
		char *sidCopy = strdup(sid.UTF8String);
		char *aidCopy = strdup(aid.UTF8String);
		dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
			qtermNotifyAnswered(sidCopy, aidCopy, (char *)decision);
			free(sidCopy);
			free(aidCopy);
		});
		completionHandler();
		return;
	}
	char *copy = NULL;
	if (sid.length > 0) {
		const char *utf8 = sid.UTF8String;
		if (utf8 != NULL) {
			copy = strdup(utf8);
		}
	}
	// Finish Apple's callback before entering Go. WindowShow / badge work
	// must not run on this stack (Wails + dispatch_sync deadlock).
	dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
		qtermNotifyActivated(copy);
		free(copy);
	});
	completionHandler();
}
@end

static void qtermApplyDockBadge(int count) {
	NSDockTile *tile = [NSApp dockTile];
	if (count <= 0) {
		tile.badgeLabel = @"";
	} else {
		tile.badgeLabel = [NSString stringWithFormat:@"%d", count];
	}
	[tile display];
	UNUserNotificationCenter *c = qtermNotificationCenter();
	if (c == nil) {
		return;
	}
	if (@available(macOS 13.3, *)) {
		[c setBadgeCount:(NSInteger)(count > 0 ? count : 0) withCompletionHandler:nil];
	}
}

void QtermNotifyInit(void) {
	static dispatch_once_t once;
	dispatch_once(&once, ^{
		qtermUNAvailable = qtermLooksLikeAppBundle();
		qtermNotifyDelegate = [QtermNotifyDelegate new];
		UNUserNotificationCenter *c = qtermNotificationCenter();
		if (c != nil) {
			c.delegate = qtermNotifyDelegate;
			UNNotificationAction *open = [UNNotificationAction actionWithIdentifier:@"qterm.open"
			                                                                 title:@"Open"
			                                                               options:UNNotificationActionOptionForeground];
			UNNotificationAction *allow = [UNNotificationAction actionWithIdentifier:QtermActionAllow
			                                                                  title:@"Allow"
			                                                                options:UNNotificationActionOptionNone];
			UNNotificationAction *deny = [UNNotificationAction actionWithIdentifier:QtermActionDeny
			                                                                 title:@"Deny"
			                                                               options:UNNotificationActionOptionDestructive];
			UNNotificationAction *always = [UNNotificationAction actionWithIdentifier:QtermActionAlways
			                                                                   title:@"Always allow"
			                                                                 options:UNNotificationActionOptionNone];
			[c setNotificationCategories:[NSSet setWithObjects:
			    qtermCategory(QtermNotifyCategory, @[ open ]),
			    qtermCategory(QtermApprovalCategory, @[ allow, deny, open ]),
			    qtermCategory(QtermApprovalAlwaysCategory, @[ allow, always, deny, open ]),
			    qtermCategory(QtermApprovalOpenCategory, @[ open, deny ]), nil]];
		}
		NSNotificationCenter *nc = [NSNotificationCenter defaultCenter];
		qtermAppActive = [NSApp isActive] ? 1 : 0;
		qtermBecameActiveObs = [nc addObserverForName:NSApplicationDidBecomeActiveNotification
		                                       object:nil
		                                        queue:[NSOperationQueue mainQueue]
		                                   usingBlock:^(NSNotification *note) {
			                                 (void)note;
			                                 qtermAppActive = 1;
			                                 qtermAppActiveChanged();
		                                   }];
		qtermResignActiveObs = [nc addObserverForName:NSApplicationDidResignActiveNotification
		                                       object:nil
		                                        queue:[NSOperationQueue mainQueue]
		                                   usingBlock:^(NSNotification *note) {
			                                 (void)note;
			                                 qtermAppActive = 0;
			                                 qtermAppActiveChanged();
		                                   }];
	});
}

// QtermNotifyRequestAuth raises the system's prompt, which only shows while the
// app was never asked. Returns 0 when macOS turned the request down without
// showing one, which it says within waitMs; the user's own answer takes as long
// as they do, and isn't waited for.
int QtermNotifyRequestAuth(int waitMs) {
	QtermNotifyInit();
	UNUserNotificationCenter *c = qtermNotificationCenter();
	if (c == nil) {
		return 0;
	}
	__block _Atomic int refused = 0;
	dispatch_semaphore_t answered = dispatch_semaphore_create(0);
	[c requestAuthorizationWithOptions:(UNAuthorizationOptionAlert | UNAuthorizationOptionSound | UNAuthorizationOptionBadge)
	                completionHandler:^(BOOL granted, NSError *error) {
		(void)granted;
		if (error != nil) {
			refused = 1;
		}
		dispatch_semaphore_signal(answered);
	}];
	if (waitMs > 0) {
		dispatch_semaphore_wait(answered, dispatch_time(DISPATCH_TIME_NOW, waitMs * NSEC_PER_MSEC));
	}
	return refused ? 0 : 1;
}

// QtermNotifyAuthStatus: 0 granted, 1 not asked, 2 denied, 3 unknown (no
// notification center, e.g. a dev build outside an .app bundle).
int QtermNotifyAuthStatus(void) {
	QtermNotifyInit();
	UNUserNotificationCenter *c = qtermNotificationCenter();
	if (c == nil) {
		return 3;
	}
	__block int status = 3;
	dispatch_semaphore_t sem = dispatch_semaphore_create(0);
	[c getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *settings) {
		switch (settings.authorizationStatus) {
		case UNAuthorizationStatusAuthorized:
		case UNAuthorizationStatusProvisional:
			status = 0;
			break;
		case UNAuthorizationStatusNotDetermined:
			status = 1;
			break;
		case UNAuthorizationStatusDenied:
			status = 2;
			break;
		default:
			status = 3;
			break;
		}
		dispatch_semaphore_signal(sem);
	}];
	dispatch_semaphore_wait(sem, dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC));
	return status;
}

void QtermSetDockBadge(int count) {
	if (count < 0) {
		count = 0;
	}
	qtermBadgeCount = count;
	dispatch_async(dispatch_get_main_queue(), ^{
		qtermApplyDockBadge(qtermBadgeCount);
	});
}

void QtermNotifyPost(const char *ident, const char *title, const char *from, const char *body, const char *sessionId, const char *approvalId, const char *answers, int silent) {
	QtermNotifyInit();
	if (ident == NULL || title == NULL) {
		return;
	}
	UNUserNotificationCenter *c = qtermNotificationCenter();
	if (c == nil) {
		return;
	}
	NSString *nid = [NSString stringWithUTF8String:ident];
	UNMutableNotificationContent *content = [UNMutableNotificationContent new];
	content.title = [NSString stringWithUTF8String:title];
	if (from != NULL && from[0] != 0) {
		content.subtitle = [NSString stringWithUTF8String:from];
	}
	if (body != NULL) {
		content.body = [NSString stringWithUTF8String:body];
	}
	content.sound = silent ? nil : [UNNotificationSound defaultSound];
	content.categoryIdentifier = QtermNotifyCategory;
	content.badge = @(qtermBadgeCount);
	if (sessionId != NULL && sessionId[0] != 0) {
		NSString *sid = [NSString stringWithUTF8String:sessionId];
		content.userInfo = @{@"sessionId": sid};
		content.threadIdentifier = sid;
		if (approvalId != NULL && approvalId[0] != 0) {
			content.userInfo = @{@"sessionId": sid, @"approvalId": [NSString stringWithUTF8String:approvalId]};
			if (answers != NULL && answers[0] != 0) {
				content.categoryIdentifier = [NSString stringWithUTF8String:answers];
			}
		}
	}
	if (@available(macOS 12.0, *)) {
		content.interruptionLevel = silent ? UNNotificationInterruptionLevelActive : UNNotificationInterruptionLevelTimeSensitive;
	}
	UNNotificationRequest *req = [UNNotificationRequest requestWithIdentifier:nid content:content trigger:nil];
	[c addNotificationRequest:req withCompletionHandler:^(NSError *error) {
		(void)error;
		dispatch_async(dispatch_get_main_queue(), ^{
			qtermApplyDockBadge(qtermBadgeCount);
		});
	}];
}

void QtermNotifyRemove(const char *ident) {
	if (ident == NULL || ident[0] == 0) {
		return;
	}
	UNUserNotificationCenter *c = qtermNotificationCenter();
	if (c == nil) {
		return;
	}
	NSString *nid = [NSString stringWithUTF8String:ident];
	if (nid.length == 0) {
		return;
	}
	NSArray<NSString *> *ids = @[ nid ];
	[c removePendingNotificationRequestsWithIdentifiers:ids];
	[c removeDeliveredNotificationsWithIdentifiers:ids];
}

int QtermAppIsActive(void) {
	return qtermAppActive;
}

void QtermBringToFront(void) {
	dispatch_async(dispatch_get_main_queue(), ^{
		[NSApp activateIgnoringOtherApps:YES];
	});
}
