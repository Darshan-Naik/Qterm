package update

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"time"
)

const verifyWithin = 2 * time.Minute

// imageIntact checks a disk image's own checksum. Swapped in tests.
var imageIntact = func(path string) error {
	ctx, cancel := context.WithTimeout(context.Background(), verifyWithin)
	defer cancel()
	return exec.CommandContext(ctx, "/usr/bin/hdiutil", "verify", "-quiet", path).Run()
}

// Verify makes sure an installer is whole before it is offered: one that
// isn't would only fail once the app has quit. A damaged one is deleted.
func Verify(path string) error {
	if err := imageIntact(path); err != nil {
		Log("installer didn't verify", err)
		_ = os.Remove(path)
		_ = os.Remove(path + verifiedSuffix)
		return errors.New("The download was damaged. Try again.")
	}
	return os.WriteFile(path+verifiedSuffix, nil, 0o644)
}

// verifiedSuffix marks an installer already checked, so the next launch can
// offer it at once.
const verifiedSuffix = ".ok"

func verified(path string) bool {
	_, err := os.Stat(path + verifiedSuffix)
	return err == nil
}
