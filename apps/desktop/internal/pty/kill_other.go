//go:build windows

package pty

import (
	"errors"

	"golang.org/x/sys/windows"
)

func isClosedPTYErrno(err error) bool {
	return errors.Is(err, windows.ERROR_BROKEN_PIPE) ||
		errors.Is(err, windows.ERROR_NO_DATA) ||
		errors.Is(err, windows.ERROR_INVALID_HANDLE)
}
