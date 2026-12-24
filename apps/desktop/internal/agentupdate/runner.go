package agentupdate

import (
	"context"
	"fmt"
	"io"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"sync"
	"time"
)

// Running an update. Installs that share a package manager (one Homebrew,
// one npm prefix) take turns under a lock; different ones run side by side.
// There is no kill timeout on purpose: stopping npm or a self-updater
// mid-write can leave a half-replaced binary. Homebrew downloads get
// connect and stall limits through a temporary curlrc instead.

const (
	outputMaxBytes   = 10_000
	progressInterval = 800 * time.Millisecond
	progressMaxLen   = 200
)

// keyedLock serializes work per key.
type keyedLock struct {
	mu    sync.Mutex
	locks map[string]*keyEntry
}

type keyEntry struct {
	mu    sync.Mutex
	users int
}

func newKeyedLock() *keyedLock { return &keyedLock{locks: map[string]*keyEntry{}} }

// busy reports whether anything holds or waits for key.
func (k *keyedLock) busy(key string) bool {
	k.mu.Lock()
	defer k.mu.Unlock()
	return k.locks[key] != nil
}

func (k *keyedLock) do(key string, fn func()) {
	k.mu.Lock()
	e := k.locks[key]
	if e == nil {
		e = &keyEntry{}
		k.locks[key] = e
	}
	e.users++
	k.mu.Unlock()

	e.mu.Lock()
	defer func() {
		e.mu.Unlock()
		k.mu.Lock()
		e.users--
		if e.users == 0 {
			delete(k.locks, key)
		}
		k.mu.Unlock()
	}()
	fn()
}

type runResult struct {
	OK     bool
	Output string // stderr then stdout, bounded
	Error  string // one line for the row
}

var (
	ansiRE       = regexp.MustCompile(`\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07|\x1b[@-_]`)
	cursorHomeRE = regexp.MustCompile(`\x1b\[(?:0*1?G|999D)`)
	spaceRE      = regexp.MustCompile(`\s+`)
	npmCodeRE    = regexp.MustCompile(`^npm (?:error|ERR!) code E`)
	npmDetailRE  = regexp.MustCompile(`^npm (?:error|ERR!)(?: (?:code|syscall|path|dest|errno|file) | A complete log of this run|$)`)
	errnoRE      = regexp.MustCompile(`\bE[A-Z]{2,}: `)
	errorWordRE  = regexp.MustCompile(`(?i)error|fail`)
)

// progressLine cleans one line of output for the row; "" to skip it.
func progressLine(line string) string {
	text := strings.TrimSpace(spaceRE.ReplaceAllString(ansiRE.ReplaceAllString(line, ""), " "))
	if text == "" {
		return ""
	}
	if r := []rune(text); len(r) > progressMaxLen {
		return string(r[:progressMaxLen-1]) + "…"
	}
	return text
}

func splitOutputLines(s string) []string {
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = strings.ReplaceAll(s, "\r", "\n")
	return strings.Split(s, "\n")
}

// failureReason picks the most telling line out of a failed update's output.
func failureReason(stdout, stderr string) string {
	clean := func(s string) []string {
		var out []string
		for _, l := range splitOutputLines(s) {
			if p := progressLine(l); p != "" {
				out = append(out, p)
			}
		}
		return out
	}
	streams := [][]string{clean(stderr), clean(stdout)}
	errLines := streams[0]
	for i, l := range errLines {
		if npmCodeRE.MatchString(l) {
			for _, next := range errLines[i+1:] {
				if !npmDetailRE.MatchString(next) {
					return next
				}
			}
			break
		}
	}
	last := func(pred func(string) bool) string {
		for _, lines := range streams {
			for i := len(lines) - 1; i >= 0; i-- {
				if pred(lines[i]) {
					return lines[i]
				}
			}
		}
		return ""
	}
	if l := last(hasErrno); l != "" {
		return l
	}
	if l := last(func(l string) bool {
		return errorWordRE.MatchString(l) && !strings.Contains(l, "A complete log of this run can be found")
	}); l != "" {
		return l
	}
	for _, lines := range streams {
		if len(lines) > 0 {
			return lines[len(lines)-1]
		}
	}
	return ""
}

// hasErrno spots an errno-style code (`EACCES: `), not a plain "ERROR: ".
func hasErrno(line string) bool {
	for _, m := range errnoRE.FindAllString(line, -1) {
		if m != "ERROR: " {
			return true
		}
	}
	return false
}

// progressWriter keeps a bounded copy of a stream and reports its newest
// line, at most every progressInterval.
type progressWriter struct {
	mu      *sync.Mutex
	buf     *capped
	partial string
	emit    func(line string)
}

func (w *progressWriter) Write(p []byte) (int, error) {
	w.mu.Lock()
	_, _ = w.buf.Write(p)
	text := cursorHomeRE.ReplaceAllString(w.partial+string(p), "\r")
	lines := splitOutputLines(text)
	w.partial = lines[len(lines)-1]
	if len(w.partial) > 4096 {
		w.partial = w.partial[len(w.partial)-4096:]
	}
	line := progressLine(w.partial)
	for i := len(lines) - 2; line == "" && i >= 0; i-- {
		line = progressLine(lines[i])
	}
	w.mu.Unlock()
	if line != "" {
		w.emit(line)
	}
	return len(p), nil
}

// throttle passes the latest value on at most every interval, plus the last
// one when it settles.
type throttle struct {
	mu      sync.Mutex
	last    time.Time
	pending string
	timer   *time.Timer
	fn      func(string)
}

func (t *throttle) push(line string) {
	t.mu.Lock()
	since := time.Since(t.last)
	if since >= progressInterval {
		t.last = time.Now()
		t.pending = ""
		fn := t.fn
		t.mu.Unlock()
		fn(line)
		return
	}
	t.pending = line
	if t.timer == nil {
		t.timer = time.AfterFunc(progressInterval-since, t.flush)
	}
	t.mu.Unlock()
}

func (t *throttle) flush() {
	t.mu.Lock()
	t.timer = nil
	next := t.pending
	t.pending = ""
	t.last = time.Now()
	fn := t.fn
	t.mu.Unlock()
	if next != "" {
		fn(next)
	}
}

func (t *throttle) stop() {
	t.mu.Lock()
	if t.timer != nil {
		t.timer.Stop()
		t.timer = nil
	}
	t.pending = ""
	t.fn = func(string) {}
	t.mu.Unlock()
}

// runUpdate runs s to completion, reporting progress lines as it goes.
func runUpdate(ctx context.Context, s *spec, onProgress func(line string)) runResult {
	if s.Replaces == "" {
		return runCommand(ctx, s, onProgress)
	}
	return replaceCask(s, func(args []string, env map[string]string) runResult {
		step := *s
		step.Args, step.Env = args, env
		return runCommand(ctx, &step, onProgress)
	})
}

// replaceCask swaps one cask for another. The old one has to go before the new
// one can be installed, so the download comes first: it is what usually fails,
// and nothing has been removed yet. If the install fails anyway, the old cask
// goes back.
func replaceCask(s *spec, brew func(args []string, env map[string]string) runResult) runResult {
	// Past the download, brew must not refresh itself and want a newer one.
	pinned := map[string]string{"HOMEBREW_NO_AUTO_UPDATE": "1"}
	for k, v := range s.Env {
		pinned[k] = v
	}
	if out := brew([]string{"fetch", "--cask", s.Cask}, s.Env); !out.OK {
		return out
	}
	if out := brew([]string{"uninstall", "--cask", s.Replaces}, pinned); !out.OK {
		return out
	}
	installed := brew([]string{"install", "--cask", s.Cask}, pinned)
	if installed.OK {
		return installed
	}
	restored := brew([]string{"install", "--cask", s.Replaces}, pinned)
	after := "The previous version was put back."
	if !restored.OK {
		after = "To put the previous version back, run brew install --cask " + s.Replaces
	}
	installed.Error = strings.TrimSuffix(installed.Error, ".") + ". " + after
	installed.Output = strings.TrimSpace(installed.Output + "\n\n" + restored.Output)
	return installed
}

func runCommand(ctx context.Context, s *spec, onProgress func(line string)) runResult {
	extra := map[string]string{}
	for k, v := range s.Env {
		extra[k] = v
	}
	if s.Homebrew && os.Getenv("HOMEBREW_CURLRC") == "" {
		if f, err := os.CreateTemp("", "qterm-brew-curlrc-*"); err == nil {
			_, _ = io.WriteString(f, "connect-timeout = 30\nspeed-limit = 1\nspeed-time = 120\n")
			_ = f.Close()
			extra["HOMEBREW_CURLRC"] = f.Name()
			defer os.Remove(f.Name())
		}
	}
	cmd := exec.CommandContext(ctx, s.Exe, s.Args...)
	cmd.Env = maintenanceEnv(extra, s.Unset)
	if home, err := os.UserHomeDir(); err == nil {
		cmd.Dir = home
	}

	th := &throttle{fn: onProgress}
	if onProgress == nil {
		th.fn = func(string) {}
	}
	var mu sync.Mutex
	stdout := &capped{max: outputMaxBytes}
	stderr := &capped{max: outputMaxBytes}
	cmd.Stdout = &progressWriter{mu: &mu, buf: stdout, emit: th.push}
	cmd.Stderr = &progressWriter{mu: &mu, buf: stderr, emit: th.push}

	err := cmd.Run()
	th.stop()

	out, errOut := stdout.String(), stderr.String()
	parts := []string{}
	if t := strings.TrimSpace(errOut); t != "" {
		parts = append(parts, t)
	}
	if t := strings.TrimSpace(out); t != "" {
		parts = append(parts, t)
	}
	combined := strings.Join(parts, "\n\n")
	if len(combined) > outputMaxBytes {
		combined = combined[:outputMaxBytes]
	}
	if err == nil {
		return runResult{OK: true, Output: combined}
	}
	summary := "The update couldn't start"
	reason := failureReason(out, errOut)
	if exit, ok := err.(*exec.ExitError); ok && exit.ExitCode() > 0 {
		summary = fmt.Sprintf("The update exited with code %d", exit.ExitCode())
	} else if reason == "" {
		reason = err.Error()
	}
	msg := summary + "."
	if reason != "" {
		msg = summary + ": " + reason
	}
	return runResult{Output: combined, Error: msg}
}
