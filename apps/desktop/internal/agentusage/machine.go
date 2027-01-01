package agentusage

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli/core"
)

const (
	httpTimeout     = 8 * time.Second
	keychainTimeout = 2 * time.Second
	maxResponse     = 4 << 20

	// How long a token the server turned away is left alone.
	rateLimitedFor = 5 * time.Minute
	rejectedFor    = 30 * time.Minute
)

// Machine is what usage readers may touch: the user's home, their shell's
// variables, the keychain, their agent CLIs, and the network. Credentials go
// only into a request to the provider they belong to; they are never kept,
// logged, or part of an error.
type Machine struct {
	Home     string
	Getenv   func(key string) string
	Keychain func(ctx context.Context, service string) string
	Run      func(ctx context.Context, bin string, args ...string) ([]byte, error)
	HTTP     *http.Client

	// Account has the CLIs run on another account than their own.
	Account core.EnvChange

	*turns
}

// turns is what every account's reads share.
type turns struct {
	slot    chan struct{}
	mu      sync.Mutex
	blocked map[[sha256.Size]byte]time.Time
}

// NewMachine reads from this computer. getenv looks a variable up in the
// user's shell environment.
func NewMachine(getenv func(string) string) *Machine {
	home, _ := os.UserHomeDir()
	m := &Machine{Home: home, Getenv: getenv, HTTP: &http.Client{Timeout: httpTimeout}, Keychain: readKeychain, turns: &turns{slot: make(chan struct{}, 1)}}
	m.Run = m.run
	return m
}

func (m *Machine) run(ctx context.Context, bin string, args ...string) ([]byte, error) {
	done, err := m.turn(ctx)
	if err != nil {
		return nil, err
	}
	defer done()
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Env = m.Account.Apply(os.Environ())
	return cmd.Output()
}

// on is this computer as another account of an agent's finds it. The keychain's
// entries are the CLIs' own logins, so that account is asked for by its CLI.
func (m *Machine) on(account core.EnvChange) *Machine {
	if account.Empty() {
		return m
	}
	its := *m
	its.Account = account
	its.Getenv = func(key string) string {
		if v, set := account.Set[key]; set {
			return v
		}
		if slices.Contains(account.Unset, key) || m.Getenv == nil {
			return ""
		}
		return m.Getenv(key)
	}
	its.Keychain = func(context.Context, string) string { return "" }
	its.Run = its.run
	return &its
}

// turn waits for a go at starting a CLI. They start one at a time, so a
// refresh doesn't launch several at once.
func (m *Machine) turn(ctx context.Context) (done func(), err error) {
	select {
	case m.slot <- struct{}{}:
		return func() { <-m.slot }, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func (m *Machine) env(keys ...string) string {
	if m.Getenv == nil {
		return ""
	}
	for _, k := range keys {
		if v := strings.TrimSpace(m.Getenv(k)); v != "" {
			return v
		}
	}
	return ""
}

func (m *Machine) path(parts ...string) string {
	return filepath.Join(append([]string{m.Home}, parts...)...)
}

// dir is an agent's own folder: where the variable says, else under home.
func (m *Machine) dir(variable, name string) string {
	if set := m.env(variable); set != "" {
		return set
	}
	return m.path(name)
}

// readJSON reads a JSON object under the user's home, nil when there is none.
func (m *Machine) readJSON(parts ...string) fields { return readJSONFile(m.path(parts...)) }

func readJSONFile(path string) fields {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var out fields
	if json.Unmarshal(b, &out) != nil {
		return nil
	}
	return out
}

func readKeychain(ctx context.Context, service string) string {
	if runtime.GOOS != "darwin" {
		return ""
	}
	ctx, cancel := context.WithTimeout(ctx, keychainTimeout)
	defer cancel()
	out, err := exec.CommandContext(ctx, "/usr/bin/security", "find-generic-password", "-s", service, "-w").Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

// errBlocked: the token was turned away lately, so it isn't tried again yet.
var errBlocked = errors.New("waiting before asking again")

type request struct {
	url     string
	token   string
	headers map[string]string
	body    string // makes it a POST
}

// ask makes one call to a provider's own API with the user's own token.
func (m *Machine) ask(ctx context.Context, r request) (fields, error) {
	key := sha256.Sum256([]byte(r.url + "\x00" + r.token))
	m.mu.Lock()
	wait := time.Until(m.blocked[key])
	m.mu.Unlock()
	if wait > 0 {
		return nil, errBlocked
	}

	method, body := http.MethodGet, io.Reader(nil)
	if r.body != "" {
		method, body = http.MethodPost, bytes.NewReader([]byte(r.body))
	}
	ctx, cancel := context.WithTimeout(ctx, httpTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, method, r.url, body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+r.token)
	req.Header.Set("Accept", "application/json")
	if r.body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, v := range r.headers {
		req.Header.Set(k, v)
	}
	res, err := m.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode/100 != 2 {
		m.block(key, res)
		return nil, fmt.Errorf("%s answered %d", req.URL.Host, res.StatusCode)
	}
	var out fields
	if err := json.NewDecoder(io.LimitReader(res.Body, maxResponse)).Decode(&out); err != nil {
		return nil, err
	}
	return out, nil
}

func (m *Machine) block(key [sha256.Size]byte, res *http.Response) {
	var hold time.Duration
	switch res.StatusCode {
	case http.StatusTooManyRequests:
		hold = max(rateLimitedFor, retryAfter(res.Header.Get("Retry-After")))
	case http.StatusUnauthorized, http.StatusForbidden:
		hold = rejectedFor
	default:
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.blocked == nil {
		m.blocked = map[[sha256.Size]byte]time.Time{}
	}
	now := time.Now()
	for k, until := range m.blocked {
		if now.After(until) {
			delete(m.blocked, k)
		}
	}
	m.blocked[key] = now.Add(hold)
}

func retryAfter(header string) time.Duration {
	if secs, err := strconv.Atoi(strings.TrimSpace(header)); err == nil && secs > 0 {
		return time.Duration(secs) * time.Second
	}
	if at, err := http.ParseTime(header); err == nil {
		return time.Until(at)
	}
	return 0
}

// askCLI runs one of the user's agent CLIs for its JSON usage report.
func (m *Machine) askCLI(ctx context.Context, timeout time.Duration, bin string, args ...string) (fields, error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	out, err := m.Run(ctx, bin, args...)
	if err != nil {
		return nil, err
	}
	// Some print a banner first.
	start := bytes.IndexByte(out, '{')
	if start < 0 {
		return nil, errors.New("no usage report")
	}
	var doc fields
	return doc, json.NewDecoder(bytes.NewReader(out[start:])).Decode(&doc)
}
