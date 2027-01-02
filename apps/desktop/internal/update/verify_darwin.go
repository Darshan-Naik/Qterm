//go:build darwin

package update

import (
	"context"
	"os/exec"
)

// imageIntact checks a disk image's own checksum. Swapped in tests.
var imageIntact = func(path string) error {
	ctx, cancel := context.WithTimeout(context.Background(), verifyWithin)
	defer cancel()
	return exec.CommandContext(ctx, "/usr/bin/hdiutil", "verify", "-quiet", path).Run()
}
