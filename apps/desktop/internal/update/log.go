package update

import (
	"fmt"
	"os"
	"path/filepath"
	"time"
)

const (
	logName    = "update.log"
	maxLogSize = 256 * 1024
)

// Log notes what went wrong with an update, next to the downloads. A packaged
// app's output goes nowhere, and an update that quietly didn't happen is
// otherwise impossible to explain. The install helper writes there too.
func Log(what string, err error) {
	f, openErr := openLog()
	if openErr != nil {
		return
	}
	defer f.Close()
	if err != nil {
		what += ": " + err.Error()
	}
	fmt.Fprintf(f, "%s %s\n", time.Now().Format(time.RFC3339), what)
}

func openLog() (*os.File, error) {
	dir, err := CacheDir()
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	path := filepath.Join(dir, logName)
	flags := os.O_CREATE | os.O_WRONLY | os.O_APPEND
	if st, err := os.Stat(path); err == nil && st.Size() > maxLogSize {
		flags |= os.O_TRUNC
	}
	return os.OpenFile(path, flags, 0o644)
}
