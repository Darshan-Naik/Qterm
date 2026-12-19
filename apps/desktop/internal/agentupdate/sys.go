// Package agentupdate keeps each agent's own CLI current: it finds how the
// CLI was installed, compares its version with the newest one that install
// would get, and runs the matching update command in the background.
package agentupdate

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"qterm/internal/agentcli/core"
)

const (
	probeMaxBytes       = 256 * 1024
	probeDefaultTimeout = 10 * time.Second
	fetchTimeout        = 6 * time.Second
	fetchMaxBytes       = 1 << 20
	wrapperMaxBytes     = 16 * 1024
)

// probeOpts bounds one short, non-interactive command.
type probeOpts struct {
	Env     map[string]string
	OKCodes []int
	Timeout time.Duration
}

type probeResult struct {
	OK     bool
	Code   int
	Stdout string
	Stderr string
}

// system is everything the resolver asks of the machine, so tests can stand
// in for it.
type system interface {
	Which(name string) string
	RealPath(p string) string
	Exists(p string) bool
	Writable(p string) bool
	ReadSmall(p string) string
	Probe(ctx context.Context, exe string, args []string, o probeOpts) probeResult
	Get(ctx context.Context, url string) []byte
}

type osSystem struct{}

func (osSystem) Which(name string) string {
	core.EnsureUserPath()
	p, err := exec.LookPath(name)
	if err != nil {
		return ""
	}
	return p
}

func (osSystem) RealPath(p string) string {
	if r, err := filepath.EvalSymlinks(p); err == nil {
		return r
	}
	return p
}

func (osSystem) Exists(p string) bool {
	_, err := os.Stat(p)
	return err == nil
}

// Writable reports whether the file and its folder can both be written, which
// a self-updater replacing the binary needs.
func (osSystem) Writable(p string) bool {
	const wOK = 0x2
	return syscall.Access(p, wOK) == nil && syscall.Access(filepath.Dir(p), wOK) == nil
}

func (osSystem) ReadSmall(p string) string {
	st, err := os.Stat(p)
	if err != nil || st.Size() > wrapperMaxBytes {
		return ""
	}
	b, err := os.ReadFile(p)
	if err != nil {
		return ""
	}
	return string(b)
}

func (osSystem) Probe(ctx context.Context, exe string, args []string, o probeOpts) probeResult {
	timeout := o.Timeout
	if timeout == 0 {
		timeout = probeDefaultTimeout
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, exe, args...)
	cmd.Env = maintenanceEnv(o.Env, nil)
	var stdout, stderr capped
	stdout.max, stderr.max = probeMaxBytes, probeMaxBytes
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	err := cmd.Run()
	code := -1
	if cmd.ProcessState != nil {
		code = cmd.ProcessState.ExitCode()
	}
	okCodes := o.OKCodes
	if len(okCodes) == 0 {
		okCodes = []int{0}
	}
	ok := ctx.Err() == nil && !stdout.truncated && code >= 0
	if ok {
		ok = false
		for _, c := range okCodes {
			if c == code {
				ok = true
			}
		}
	}
	if err != nil && code < 0 {
		ok = false
	}
	return probeResult{OK: ok, Code: code, Stdout: stdout.String(), Stderr: stderr.String()}
}

func (osSystem) Get(ctx context.Context, url string) []byte {
	if url == "" {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, fetchTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil
	}
	req.Header.Set("Accept", "application/json, text/plain")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode > 299 {
		return nil
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, fetchMaxBytes))
	if err != nil {
		return nil
	}
	return b
}

// maintenanceEnv is the app's environment with the user's PATH, colour off,
// git never prompting, plus extra and minus unset.
func maintenanceEnv(extra map[string]string, unset []string) []string {
	core.EnsureUserPath()
	env := map[string]string{}
	order := []string{}
	for _, kv := range os.Environ() {
		if k, v, ok := strings.Cut(kv, "="); ok && k != "" {
			if _, seen := env[k]; !seen {
				order = append(order, k)
			}
			env[k] = v
		}
	}
	set := func(k, v string) {
		if _, seen := env[k]; !seen {
			order = append(order, k)
		}
		env[k] = v
	}
	set("GIT_TERMINAL_PROMPT", "0")
	set("CLICOLOR", "0")
	set("FORCE_COLOR", "0")
	for k, v := range extra {
		set(k, v)
	}
	for _, k := range unset {
		delete(env, k)
	}
	out := make([]string, 0, len(env))
	for _, k := range order {
		if v, ok := env[k]; ok {
			out = append(out, k+"="+v)
		}
	}
	return out
}

// capped is a bytes.Buffer that stops growing at max.
type capped struct {
	bytes.Buffer
	max       int
	truncated bool
}

func (c *capped) Write(p []byte) (int, error) {
	room := c.max - c.Len()
	if room <= 0 {
		c.truncated = true
		return len(p), nil
	}
	if len(p) > room {
		c.truncated = true
		c.Buffer.Write(p[:room])
		return len(p), nil
	}
	return c.Buffer.Write(p)
}
