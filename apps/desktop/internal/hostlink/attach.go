package hostlink

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

const (
	lockName = "host.lock"
	logName  = "host.log"
	// startWithin is how long a host has to open its door: a slow disk and a
	// login shell to read the environment from.
	startWithin = 40 * time.Second
	stopWithin  = 20 * time.Second
	buildLen    = 16
)

// OwnBuild names this very binary, so an app can tell whether a machine has
// the one it would install.
func OwnBuild() string {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	f, err := os.Open(exe)
	if err != nil {
		return ""
	}
	defer f.Close()
	return BuildOf(f)
}

// BuildOf names a host binary by what is in it.
func BuildOf(r io.Reader) string {
	h := sha256.New()
	if _, err := io.Copy(h, r); err != nil {
		return ""
	}
	return hex.EncodeToString(h.Sum(nil))[:buildLen]
}

// Hold makes this process the only host of dataDir, until released.
func Hold(dataDir string) (release func(), err error) {
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(filepath.Join(dataDir, lockName), os.O_RDWR|os.O_CREATE, 0o600)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		_ = f.Close()
		return nil, errors.New("a host is running already")
	}
	_ = f.Truncate(0)
	_, _ = f.WriteAt([]byte(strconv.Itoa(os.Getpid())), 0)
	return func() { _ = f.Close() }, nil
}

// holder is the process holding dataDir, 0 when none does.
func holder(dataDir string) int {
	f, err := os.OpenFile(filepath.Join(dataDir, lockName), os.O_RDWR, 0)
	if err != nil {
		return 0
	}
	defer f.Close()
	if syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB) == nil {
		return 0
	}
	raw, _ := io.ReadAll(io.LimitReader(f, 32))
	pid, _ := strconv.Atoi(strings.TrimSpace(string(raw)))
	return pid
}

// Running reports whether dataDir has a host.
func Running(dataDir string) bool { return holder(dataDir) != 0 }

// Retire asks the host of dataDir to end once it has nothing going on.
func Retire(dataDir string) error {
	pid := holder(dataDir)
	if pid <= 1 {
		return nil
	}
	return syscall.Kill(pid, syscall.SIGUSR1)
}

// Stop ends the host of dataDir, and with it every session it runs.
func Stop(dataDir string) error {
	pid := holder(dataDir)
	if pid <= 1 {
		return nil
	}
	if err := syscall.Kill(pid, syscall.SIGTERM); err != nil && !errors.Is(err, syscall.ESRCH) {
		return err
	}
	for end := time.Now().Add(stopWithin); time.Now().Before(end); time.Sleep(100 * time.Millisecond) {
		if holder(dataDir) == 0 {
			return nil
		}
	}
	return errors.New("the host is still closing its sessions")
}

// Starter starts a host that isn't running. What it gives back says, while the
// host is still to answer, why it never will; nil when that can't be told.
type Starter func() (gaveUp func() error, err error)

// Attach joins in and out to the host of dataDir, starting it first when it
// isn't running. The host outlives this: closing ssh leaves its sessions be.
func Attach(dataDir string, start Starter, in io.Reader, out io.Writer) error {
	path := filepath.Join(dataDir, SocketName)
	conn, err := net.Dial("unix", path)
	if err != nil {
		if conn, err = startAndDial(path, start); err != nil {
			return err
		}
	}
	defer conn.Close()
	go func() {
		_, _ = io.Copy(conn, in)
		_ = conn.Close()
	}()
	_, _ = io.Copy(out, conn)
	return nil
}

func startAndDial(path string, start Starter) (net.Conn, error) {
	gaveUp, err := start()
	if err != nil {
		return nil, err
	}
	for end := time.Now().Add(startWithin); time.Now().Before(end); time.Sleep(50 * time.Millisecond) {
		// Asked before the door is tried: one may have opened it and gone on.
		var failed error
		if gaveUp != nil {
			failed = gaveUp()
		}
		if conn, err := net.Dial("unix", path); err == nil {
			return conn, nil
		}
		if failed != nil {
			return nil, failed
		}
	}
	return nil, errors.New("it is taking too long to start")
}

// ServeDetached starts this binary as the host of dataDir, in a session of its
// own, so that the end of ssh's doesn't reach it.
func ServeDetached(dataDir string) Starter {
	return func() (func() error, error) {
		if err := os.MkdirAll(dataDir, 0o700); err != nil {
			return nil, err
		}
		exe, err := os.Executable()
		if err != nil {
			return nil, err
		}
		logPath := filepath.Join(dataDir, logName)
		log, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
		if err != nil {
			return nil, err
		}
		defer log.Close()
		cmd := exec.Command(exe, "serve")
		cmd.Stdout, cmd.Stderr = log, log
		if home, err := os.UserHomeDir(); err == nil {
			cmd.Dir = home
		}
		cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
		if err := cmd.Start(); err != nil {
			return nil, err
		}
		ended := make(chan struct{})
		go func() { _ = cmd.Wait(); close(ended) }()
		return func() error {
			select {
			case <-ended:
				// Another attach may have started one in the meantime.
				if holder(dataDir) == 0 {
					return fmt.Errorf("the host didn't start: %s", lastLine(logPath))
				}
			default:
			}
			return nil
		}, nil
	}
}

func lastLine(path string) string {
	raw, _ := os.ReadFile(path)
	lines := strings.Split(strings.TrimSpace(string(raw)), "\n")
	return strings.TrimSpace(lines[len(lines)-1])
}
