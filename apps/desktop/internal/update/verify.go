package update

import (
	"archive/tar"
	"compress/gzip"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
	"time"
)

const verifyWithin = 2 * time.Minute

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

// verifyTarGz checks that a Linux release tarball decompresses cleanly to EOF
// and contains the qterm/q-term binary.
func verifyTarGz(path string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	gz, err := gzip.NewReader(f)
	if err != nil {
		return err
	}
	defer gz.Close()
	tr := tar.NewReader(gz)
	hasBinary := false
	for {
		hdr, err := tr.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return err
		}
		name := strings.TrimPrefix(hdr.Name, "./")
		if name == "qterm/q-term" && hdr.Typeflag == tar.TypeReg && hdr.Size > 0 {
			hasBinary = true
		}
		if _, err := io.Copy(io.Discard, tr); err != nil {
			return err
		}
	}
	if !hasBinary {
		return fmt.Errorf("archive missing qterm/q-term")
	}
	return nil
}

// verifiedSuffix marks an installer already checked, so the next launch can
// offer it at once.
const verifiedSuffix = ".ok"

func verified(path string) bool {
	_, err := os.Stat(path + verifiedSuffix)
	return err == nil
}
