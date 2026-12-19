//go:build darwin

// C bodies live in keychain_darwin.m.
package keychain

/*
#cgo CFLAGS: -fobjc-arc
#cgo LDFLAGS: -framework Foundation -framework Security -framework LocalAuthentication
#include <stdlib.h>

int QKCGet(const char *service, const char *account, void **out, int *outLen);
int QKCSet(const char *service, const char *account, const void *data, int len);
int QKCConfirmOwner(const char *reason);
*/
import "C"
import (
	"fmt"
	"unsafe"
)

// Get reads the item stored under service and account.
func Get(service, account string) ([]byte, error) {
	cs, ca := C.CString(service), C.CString(account)
	defer C.free(unsafe.Pointer(cs))
	defer C.free(unsafe.Pointer(ca))
	var out unsafe.Pointer
	var n C.int
	switch status := C.QKCGet(cs, ca, &out, &n); status {
	case 0:
		defer C.free(out)
		return C.GoBytes(out, n), nil
	case -25300: // errSecItemNotFound
		return nil, ErrNotFound
	default:
		return nil, fmt.Errorf("keychain read failed (%d)", int(status))
	}
}

// Set stores data under service and account, replacing what was there.
func Set(service, account string, data []byte) error {
	if len(data) == 0 {
		return fmt.Errorf("nothing to store")
	}
	cs, ca := C.CString(service), C.CString(account)
	defer C.free(unsafe.Pointer(cs))
	defer C.free(unsafe.Pointer(ca))
	if status := C.QKCSet(cs, ca, unsafe.Pointer(&data[0]), C.int(len(data))); status != 0 {
		return fmt.Errorf("keychain write failed (%d)", int(status))
	}
	return nil
}

// ConfirmOwner asks for Touch ID (or the login password) where the Mac has
// Touch ID; without it there's nothing to ask and it returns nil.
func ConfirmOwner(reason string) error {
	cr := C.CString(reason)
	defer C.free(unsafe.Pointer(cr))
	if C.QKCConfirmOwner(cr) != 0 {
		return ErrNotConfirmed
	}
	return nil
}
