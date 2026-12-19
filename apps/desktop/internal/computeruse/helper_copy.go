package computeruse

import (
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// runnableHelper returns the path to run a bundled helper from. Run from
// inside the .app, macOS checks it against the app's own grant, which an
// ad-hoc signed app pins to its main executable, so Accessibility and Screen
// Recording are refused however the switches are set. A copy outside the
// bundle is attributed to the process that started it, so the app's grant
// applies. One copy per version; earlier versions' copies are removed.
// Unbundled (dev) helpers, or a failed copy, run in place.
func runnableHelper(bundled, dataDir, version string) string {
	if bundled == "" || dataDir == "" || !strings.Contains(bundled, ".app/Contents/") {
		return bundled
	}
	src, err := os.Stat(bundled)
	if err != nil {
		return bundled
	}
	dir := filepath.Join(dataDir, "computer-use")
	name := helperBinary + "-" + safeVersion(version)
	target := filepath.Join(dir, name)
	if st, err := os.Stat(target); err != nil || st.Size() != src.Size() {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return bundled
		}
		partial := target + "." + strconv.Itoa(os.Getpid()) + ".part"
		if err := copyExecutable(bundled, partial); err != nil {
			_ = os.Remove(partial)
			return bundled
		}
		if err := os.Rename(partial, target); err != nil {
			_ = os.Remove(partial)
			return bundled
		}
	}
	if entries, err := os.ReadDir(dir); err == nil {
		for _, e := range entries {
			if e.Name() != name {
				_ = os.RemoveAll(filepath.Join(dir, e.Name()))
			}
		}
	}
	return target
}

func safeVersion(v string) string {
	v = strings.TrimSpace(v)
	if v == "" {
		return "dev"
	}
	return strings.Map(func(r rune) rune {
		if r == '/' || r == '\\' || r == ' ' {
			return '-'
		}
		return r
	}, v)
}

func copyExecutable(from, to string) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(to, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		return err
	}
	return out.Close()
}
