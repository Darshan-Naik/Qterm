#import <Foundation/Foundation.h>
#import <Security/Security.h>
#import <LocalAuthentication/LocalAuthentication.h>
#include <stdlib.h>
#include <string.h>

static NSDictionary *baseQuery(const char *service, const char *account) {
	return @{
		(__bridge id)kSecClass : (__bridge id)kSecClassGenericPassword,
		(__bridge id)kSecAttrService : [NSString stringWithUTF8String:service],
		(__bridge id)kSecAttrAccount : [NSString stringWithUTF8String:account],
	};
}

int QKCGet(const char *service, const char *account, void **out, int *outLen) {
	@autoreleasepool {
		NSMutableDictionary *q = [baseQuery(service, account) mutableCopy];
		q[(__bridge id)kSecReturnData] = @YES;
		q[(__bridge id)kSecMatchLimit] = (__bridge id)kSecMatchLimitOne;
		CFTypeRef result = NULL;
		OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)q, &result);
		if (status != errSecSuccess) return (int)status;
		NSData *data = (__bridge_transfer NSData *)result;
		*outLen = (int)data.length;
		*out = malloc(data.length > 0 ? data.length : 1);
		memcpy(*out, data.bytes, data.length);
		return 0;
	}
}

int QKCSet(const char *service, const char *account, const void *bytes, int len) {
	@autoreleasepool {
		NSDictionary *q = baseQuery(service, account);
		NSData *data = [NSData dataWithBytes:bytes length:(NSUInteger)len];
		OSStatus status = SecItemUpdate((__bridge CFDictionaryRef)q,
		                                (__bridge CFDictionaryRef) @{(__bridge id)kSecValueData : data});
		if (status == errSecItemNotFound) {
			NSMutableDictionary *add = [q mutableCopy];
			add[(__bridge id)kSecValueData] = data;
			add[(__bridge id)kSecAttrAccessible] = (__bridge id)kSecAttrAccessibleWhenUnlocked;
			status = SecItemAdd((__bridge CFDictionaryRef)add, NULL);
		}
		return (int)status;
	}
}

// 0 when confirmed or when the Mac has no Touch ID to ask with.
int QKCConfirmOwner(const char *reason) {
	@autoreleasepool {
		LAContext *ctx = [LAContext new];
		NSError *err = nil;
		if (![ctx canEvaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics error:&err]) return 0;
		dispatch_semaphore_t done = dispatch_semaphore_create(0);
		__block BOOL ok = NO;
		[ctx evaluatePolicy:LAPolicyDeviceOwnerAuthentication
		    localizedReason:[NSString stringWithUTF8String:reason]
		              reply:^(BOOL success, NSError *_Nullable e) {
			                ok = success;
			                dispatch_semaphore_signal(done);
		              }];
		dispatch_semaphore_wait(done, DISPATCH_TIME_FOREVER);
		return ok ? 0 : 1;
	}
}
