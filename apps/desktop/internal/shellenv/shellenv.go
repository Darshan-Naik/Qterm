// Package shellenv captures the user's login-shell environment per working
// directory.
//
// The process PATH is merged with the login shell's once at start (see
// agentcli/core.EnsureUserPath), but shell init may depend on where it runs:
// version managers (mise, asdf, nvm with .nvmrc hooks, direnv) pick a
// toolchain from the folder's own config while the rc files load. Tools run
// for a project (language servers, their installers, ripgrep) should see that
// folder's toolchain, not whatever the app's own start directory picked.
//
// A snapshot goes stale when the user edits their rc files, so every folder
// used lately is re-captured on a timer and again when the app comes back to
// the front. Callers never wait on a refresh: Peek returns what is known and
// the capture happens behind it. Load waits only when nothing is known yet.
package shellenv

import (
	"bytes"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

const (
	// How old a snapshot may get before the timer replaces it, and how old
	// before a use or the app regaining focus does.
	refreshAfter      = 5 * time.Minute
	refreshOnUseAfter = time.Minute
	refreshTick       = time.Minute
	// Only folders used this recently are kept fresh.
	keepFresh      = time.Hour
	captureTimeout = 20 * time.Second
	maxEntries     = 64
	// rc files are free to print; the environment is whatever sits between these.
	mark = "__qterm_env__"
)

// Keys that describe the capturing shell rather than the user's setup.
var droppedKeys = map[string]bool{
	"_": true, "OLDPWD": true, "TERM": true, "COLUMNS": true, "LINES": true, "TTY": true, "GPG_TTY": true,
}

type entry struct {
	env        []string
	path       string
	capturedAt time.Time
	usedAt     time.Time
	bins       map[string]string
}

type cache struct {
	mu       sync.Mutex
	entries  map[string]*entry
	inflight map[string]chan struct{}
	sweeping bool
	ticker   bool
	// capture is swapped in tests.
	capture func(dir string) []string
}

var shared = &cache{
	entries:  map[string]*entry{},
	inflight: map[string]chan struct{}{},
	capture:  captureShell,
}

func enabled() bool { return runtime.GOOS != "windows" }

func keyFor(dir string) string {
	if dir == "" {
		dir, _ = os.Getwd()
	}
	return filepath.Clean(dir)
}

// Peek returns the folder's environment if one is known, starting a capture
// behind when there is none or it is ageing. Nil means "use the process env".
func Peek(dir string) []string {
	if !enabled() {
		return nil
	}
	e := shared.peek(keyFor(dir))
	if e == nil {
		return nil
	}
	return e.env
}

// Load returns the folder's environment, capturing it first when nothing is
// known. Nil when the shell could not be captured.
func Load(dir string) []string {
	if !enabled() {
		return nil
	}
	key := keyFor(dir)
	if e := shared.peek(key); e != nil {
		return e.env
	}
	if e := shared.refresh(key); e != nil {
		return e.env
	}
	return nil
}

// LookPath finds bin on the folder's PATH (capturing it if need be), then on
// the process PATH. Empty when neither has it.
func LookPath(bin, dir string) string {
	if enabled() {
		key := keyFor(dir)
		e := shared.peek(key)
		if e == nil {
			e = shared.refresh(key)
		}
		if e != nil {
			if p := shared.findOnPath(e, bin); p != "" {
				return p
			}
		}
	}
	p, err := exec.LookPath(bin)
	if err != nil {
		return ""
	}
	return p
}

// Env returns the environment a child run in dir should get: the process
// env with the folder's login-shell env laid over it (waiting for a first
// capture), PATH merged so nothing the app already had is lost.
func Env(dir string) []string {
	return overlay(os.Environ(), Load(dir))
}

// Once is Env for a process that needs it a single time: nothing is kept, nor
// captured again.
func Once(dir string) []string {
	if !enabled() {
		return os.Environ()
	}
	return overlay(os.Environ(), captureShell(dir))
}

// overlay lays captured over base; PATH is captured's followed by base's.
func overlay(base, captured []string) []string {
	if captured == nil {
		return base
	}
	vals := make(map[string]string, len(base)+len(captured))
	order := make([]string, 0, len(base)+len(captured))
	set := func(kv string) {
		eq := strings.IndexByte(kv, '=')
		if eq <= 0 {
			return
		}
		k := kv[:eq]
		if _, ok := vals[k]; !ok {
			order = append(order, k)
		}
		vals[k] = kv[eq+1:]
	}
	for _, kv := range base {
		set(kv)
	}
	basePath := vals["PATH"]
	for _, kv := range captured {
		set(kv)
	}
	vals["PATH"] = mergePath(vals["PATH"], basePath)
	if _, ok := vals["PATH"]; ok && !containsKey(order, "PATH") {
		order = append(order, "PATH")
	}
	out := make([]string, 0, len(order))
	for _, k := range order {
		out = append(out, k+"="+vals[k])
	}
	return out
}

func containsKey(keys []string, k string) bool {
	for _, v := range keys {
		if v == k {
			return true
		}
	}
	return false
}

func mergePath(parts ...string) string {
	seen := map[string]bool{}
	out := make([]string, 0, 32)
	for _, part := range parts {
		for _, p := range filepath.SplitList(part) {
			if p == "" || seen[p] {
				continue
			}
			seen[p] = true
			out = append(out, p)
		}
	}
	return strings.Join(out, string(os.PathListSeparator))
}

// RefreshOnFocus re-captures recently used folders whose snapshot is over a
// minute old. Call when the app comes back to the front.
func RefreshOnFocus() {
	if !enabled() {
		return
	}
	go shared.refreshRecent(refreshOnUseAfter)
}

func (c *cache) peek(key string) *entry {
	c.mu.Lock()
	e := c.entries[key]
	now := time.Now()
	if e != nil {
		e.usedAt = now
	}
	c.startTickerLocked()
	c.mu.Unlock()
	if e == nil || now.Sub(e.capturedAt) > refreshOnUseAfter {
		go c.refresh(key)
	}
	return e
}

// refresh captures key's environment, sharing an in-flight capture. A failed
// capture keeps whatever was there: stale beats none.
func (c *cache) refresh(key string) *entry {
	c.mu.Lock()
	if ch, ok := c.inflight[key]; ok {
		c.mu.Unlock()
		<-ch
		c.mu.Lock()
		defer c.mu.Unlock()
		return c.entries[key]
	}
	ch := make(chan struct{})
	c.inflight[key] = ch
	c.mu.Unlock()

	env := c.capture(key)

	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.inflight, key)
	close(ch)
	prev := c.entries[key]
	if env == nil {
		return prev
	}
	now := time.Now()
	e := &entry{env: env, path: envValue(env, "PATH"), capturedAt: now, usedAt: now, bins: map[string]string{}}
	if prev != nil {
		e.usedAt = prev.usedAt
	}
	c.entries[key] = e
	c.evictLocked()
	return e
}

// evictLocked drops the least recently used folders past the cap.
func (c *cache) evictLocked() {
	for len(c.entries) > maxEntries {
		var oldestKey string
		var oldest time.Time
		for k, e := range c.entries {
			if oldestKey == "" || e.usedAt.Before(oldest) {
				oldestKey, oldest = k, e.usedAt
			}
		}
		delete(c.entries, oldestKey)
	}
}

func (c *cache) startTickerLocked() {
	if c.ticker {
		return
	}
	c.ticker = true
	go func() {
		t := time.NewTicker(refreshTick)
		defer t.Stop()
		for range t.C {
			c.refreshRecent(refreshAfter)
		}
	}()
}

// refreshRecent re-captures, one shell at a time, every recently used folder
// whose snapshot is older than olderThan.
func (c *cache) refreshRecent(olderThan time.Duration) {
	c.mu.Lock()
	if c.sweeping {
		c.mu.Unlock()
		return
	}
	c.sweeping = true
	now := time.Now()
	var due []string
	for k, e := range c.entries {
		if now.Sub(e.usedAt) < keepFresh && now.Sub(e.capturedAt) > olderThan {
			due = append(due, k)
		}
	}
	c.mu.Unlock()
	for _, k := range due {
		c.refresh(k)
	}
	c.mu.Lock()
	c.sweeping = false
	c.mu.Unlock()
}

func (c *cache) findOnPath(e *entry, bin string) string {
	if filepath.IsAbs(bin) {
		if isExecutable(bin) {
			return bin
		}
		return ""
	}
	c.mu.Lock()
	known := e.bins[bin]
	c.mu.Unlock()
	if known != "" && isExecutable(known) {
		return known
	}
	for _, dir := range filepath.SplitList(e.path) {
		if dir == "" {
			continue
		}
		candidate := filepath.Join(dir, bin)
		if isExecutable(candidate) {
			c.mu.Lock()
			e.bins[bin] = candidate
			c.mu.Unlock()
			return candidate
		}
	}
	return ""
}

func isExecutable(p string) bool {
	st, err := os.Stat(p)
	return err == nil && !st.IsDir() && st.Mode()&0o111 != 0
}

func envValue(env []string, key string) string {
	prefix := key + "="
	for i := len(env) - 1; i >= 0; i-- {
		if strings.HasPrefix(env[i], prefix) {
			return env[i][len(prefix):]
		}
	}
	return ""
}

func loginShell() string {
	if s := os.Getenv("SHELL"); s != "" {
		return s
	}
	if runtime.GOOS == "darwin" {
		return "/bin/zsh"
	}
	return "/bin/bash"
}

// captureShell runs the login shell interactively in dir and reads back its
// environment. Nil on failure.
func captureShell(dir string) []string {
	if st, err := os.Stat(dir); err != nil || !st.IsDir() {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), captureTimeout)
	defer cancel()
	script := "printf '%s' " + mark + "; command env -0; printf '%s' " + mark
	cmd := exec.CommandContext(ctx, loginShell(), "-i", "-l", "-c", script)
	cmd.Dir = dir
	cmd.Stdin = nil
	cmd.Stderr = nil
	out, err := cmd.Output()
	if err != nil && len(out) == 0 {
		return nil
	}
	return parse(out, dir)
}

// parse reads `env -0` output between the marks.
func parse(out []byte, dir string) []string {
	start := bytes.Index(out, []byte(mark))
	end := bytes.LastIndex(out, []byte(mark))
	if start < 0 || end <= start {
		return nil
	}
	body := out[start+len(mark) : end]
	env := make([]string, 0, 64)
	hasPath := false
	for _, pair := range bytes.Split(body, []byte{0}) {
		eq := bytes.IndexByte(pair, '=')
		if eq <= 0 {
			continue
		}
		key := string(pair[:eq])
		if droppedKeys[key] || key == "PWD" {
			continue
		}
		if key == "PATH" {
			hasPath = true
		}
		env = append(env, string(pair))
	}
	if !hasPath {
		return nil
	}
	return append(env, "PWD="+dir)
}
