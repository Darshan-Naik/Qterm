//go:build windows

package machines

import (
	"context"
	"errors"
)

func (s shell) signIn(_ context.Context, address, _, _, _ string) (answered, more bool, said string, err error) {
	return false, false, "", errors.New("Copy your SSH public key to " + address + " from a terminal first, then connect again.")
}
