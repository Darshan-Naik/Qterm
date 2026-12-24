//go:build darwin

package fsx

/*
#cgo LDFLAGS: -framework Foundation
#include <stdlib.h>

char *qtermMoveToTrash(const char *path);
*/
import "C"

import (
	"errors"
	"unsafe"
)

func trashPath(abs string) error {
	p := C.CString(abs)
	defer C.free(unsafe.Pointer(p))
	why := C.qtermMoveToTrash(p)
	if why == nil {
		return nil
	}
	defer C.free(unsafe.Pointer(why))
	return errors.New(C.GoString(why))
}
