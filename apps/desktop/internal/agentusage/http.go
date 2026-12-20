package agentusage

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"math"
	"net/http"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"qterm/internal/shellenv"
)

const (
	httpDefaultTimeout = 8 * time.Second
	keychainTimeout    = 2 * time.Second
	keychainCacheTTL   = 60 * time.Second
)

// usageHTTP uses the system proxy settings and trust store, like the CLIs do.
var usageHTTP = &http.Client{Transport: http.DefaultTransport}

type httpResult struct {
	ok         bool
	status     int
	body       []byte
	retryAfter time.Duration
}

type httpRequest struct {
	method  string
	headers map[string]string
	body    string
	timeout time.Duration
}

// fetchJSONDetailed never fails loudly: network errors, timeouts and non-2xx
// answers come back as ok=false with the status when there was one.
func fetchJSONDetailed(url string, req httpRequest) httpResult {
	timeout := req.timeout
	if timeout <= 0 {
		timeout = httpDefaultTimeout
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	method := req.method
	if method == "" {
		method = http.MethodGet
	}
	var body io.Reader
	if req.body != "" {
		body = bytes.NewBufferString(req.body)
	}
	r, err := http.NewRequestWithContext(ctx, method, url, body)
	if err != nil {
		return httpResult{}
	}
	for k, v := range req.headers {
		r.Header.Set(k, v)
	}
	resp, err := usageHTTP.Do(r)
	if err != nil {
		return httpResult{}
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 64*1024))
		return httpResult{status: resp.StatusCode, retryAfter: parseRetryAfter(resp.Header.Get("Retry-After"))}
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
	if err != nil {
		return httpResult{status: resp.StatusCode}
	}
	return httpResult{ok: true, status: resp.StatusCode, body: data}
}

// fetchJSON decodes a 2xx JSON answer into out; false on any failure.
func fetchJSON(url string, req httpRequest, out any) bool {
	res := fetchJSONDetailed(url, req)
	if !res.ok {
		return false
	}
	return json.Unmarshal(res.body, out) == nil
}

func parseRetryAfter(h string) time.Duration {
	h = strings.TrimSpace(h)
	if h == "" {
		return 0
	}
	if secs, err := strconv.ParseFloat(h, 64); err == nil && secs > 0 {
		return time.Duration(secs * float64(time.Second))
	}
	if t, err := http.ParseTime(h); err == nil {
		if d := time.Until(t); d > 0 {
			return d
		}
	}
	return 0
}

type keychainEntry struct {
	value   string
	expires time.Time
}

var keychainCache = struct {
	mu    sync.Mutex
	items map[string]keychainEntry
}{items: map[string]keychainEntry{}}

// readKeychainPassword reads a generic password another CLI stored in the
// login keychain, cached briefly so background ticks don't keep spawning
// `security`. Empty off macOS or on any failure.
func readKeychainPassword(service string) string {
	if runtime.GOOS != "darwin" {
		return ""
	}
	keychainCache.mu.Lock()
	if e, ok := keychainCache.items[service]; ok && time.Now().Before(e.expires) {
		keychainCache.mu.Unlock()
		return e.value
	}
	keychainCache.mu.Unlock()

	ctx, cancel := context.WithTimeout(context.Background(), keychainTimeout)
	defer cancel()
	out, err := exec.CommandContext(ctx, "security", "find-generic-password", "-s", service, "-w").Output()
	value := ""
	if err == nil {
		value = strings.TrimSpace(string(out))
	}
	keychainCache.mu.Lock()
	keychainCache.items[service] = keychainEntry{value: value, expires: time.Now().Add(keychainCacheTTL)}
	keychainCache.mu.Unlock()
	return value
}

// readJSONFile decodes a JSON file into out; false when missing or invalid.
func readJSONFile(path string, out any) bool {
	data, err := os.ReadFile(path)
	if err != nil {
		return false
	}
	return json.Unmarshal(data, out) == nil
}

// num reads a finite number from a JSON value (number or numeric string,
// a trailing % allowed).
func num(v any) (float64, bool) {
	switch x := v.(type) {
	case float64:
		if math.IsNaN(x) || math.IsInf(x, 0) {
			return 0, false
		}
		return x, true
	case int:
		return float64(x), true
	case int64:
		return float64(x), true
	case json.Number:
		f, err := x.Float64()
		return f, err == nil
	case string:
		s := strings.TrimSuffix(strings.TrimSpace(x), "%")
		if s == "" {
			return 0, false
		}
		f, err := strconv.ParseFloat(s, 64)
		if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
			return 0, false
		}
		return f, true
	}
	return 0, false
}

// firstNum returns the first value that reads as a number.
func firstNum(vals ...any) (float64, bool) {
	for _, v := range vals {
		if n, ok := num(v); ok {
			return n, true
		}
	}
	return 0, false
}

// str trims a JSON string value; "" for anything else.
func str(v any) string {
	if s, ok := v.(string); ok {
		return strings.TrimSpace(s)
	}
	return ""
}

// firstStr returns the first non-empty string value.
func firstStr(vals ...any) string {
	for _, v := range vals {
		if s := str(v); s != "" {
			return s
		}
	}
	return ""
}

// firstPresent returns the first non-nil value.
func firstPresent(vals ...any) any {
	for _, v := range vals {
		if v != nil {
			return v
		}
	}
	return nil
}

func pctWindow(label string, pct float64, resets any) Window {
	return Window{Label: label, UsedPercent: clampPct(math.Round(pct)), ResetsAt: formatResetAny(resets, 0)}
}

func liveLimitsOf(windows []Window, note string) *Limits {
	if len(windows) == 0 {
		return nil
	}
	return &Limits{Windows: windows, Source: "live", Note: note}
}

// userEnv reads a variable from the process env, then from the user's login
// shell (an app opened from the Dock doesn't inherit shell exports).
func userEnv(key string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	prefix := key + "="
	for _, kv := range shellenv.Load(home) {
		if strings.HasPrefix(kv, prefix) {
			return strings.TrimSpace(kv[len(prefix):])
		}
	}
	return ""
}

// userLookPath finds a binary on the login shell's PATH, then the app's.
func userLookPath(bin string) string {
	home, _ := os.UserHomeDir()
	return shellenv.LookPath(bin, home)
}
