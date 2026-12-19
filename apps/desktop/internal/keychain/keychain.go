// Package keychain keeps small secrets in the macOS login keychain and asks
// the Mac's owner to confirm before a secret is shown. Other platforms report
// ErrUnavailable.
package keychain

import "errors"

var (
	// ErrUnavailable means there is no keychain to use.
	ErrUnavailable = errors.New("the system keychain isn't available")
	// ErrNotFound means no item is stored under that service and account.
	ErrNotFound = errors.New("not in the keychain")
	// ErrNotConfirmed means the owner cancelled or failed the check.
	ErrNotConfirmed = errors.New("not confirmed")
)
