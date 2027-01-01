package sharedmcp

import (
	"bytes"
	"errors"
	"io"
	"os"
	"regexp"
	"strings"
	"sync"

	"qterm/internal/agentcli/core"
)

// envRef is ${NAME}, ${NAME:-fallback} or ${env:NAME}: how agents let a server's
// settings name a variable of the user's instead of holding its value.
var envRef = regexp.MustCompile(`\$\{(?:env:)?([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}`)

// expand fills those in from env. One nobody set stays as it is written.
func expand(s string, env func(string) (string, bool)) string {
	return envRef.ReplaceAllStringFunc(s, func(ref string) string {
		m := envRef.FindStringSubmatch(ref)
		if v, ok := env(m[1]); ok {
			return v
		}
		if strings.Contains(ref, ":-") {
			return m[2]
		}
		return ref
	})
}

// namesEnv reports whether any of a server's settings name a variable.
func namesEnv(c core.MCPServer) bool {
	found := envRef.MatchString(c.Command)
	for _, arg := range c.Args {
		found = found || envRef.MatchString(arg)
	}
	for _, m := range []map[string]string{c.Env, c.Headers} {
		for _, v := range m {
			found = found || envRef.MatchString(v)
		}
	}
	return found
}

// expanded is the server as it is run. The address is used as it is written.
func expanded(c core.MCPServer, env []string) core.MCPServer {
	lookup := func(key string) (string, bool) { return envOf(env, key) }
	c.Command = expand(c.Command, lookup)
	args := make([]string, len(c.Args))
	for i, arg := range c.Args {
		args[i] = expand(arg, lookup)
	}
	c.Args = args
	all := func(m map[string]string) map[string]string {
		out := make(map[string]string, len(m))
		for k, v := range m {
			out[k] = expand(v, lookup)
		}
		return out
	}
	c.Env, c.Headers = all(c.Env), all(c.Headers)
	return c
}

func envOf(env []string, key string) (string, bool) {
	for i := len(env) - 1; i >= 0; i-- {
		if v, ok := strings.CutPrefix(env[i], key+"="); ok {
			return v, true
		}
	}
	return "", false
}

// hidden blanks a server's keys in text that came from outside: what a server
// or its command says went wrong may quote what it was given.
func hidden(text string, c core.MCPServer, more ...string) string {
	secrets := append([]string{c.ClientSecret}, more...)
	for _, v := range c.Env {
		secrets = append(secrets, v)
	}
	for _, v := range c.Headers {
		secrets = append(secrets, v)
		if _, key, ok := strings.Cut(v, " "); ok { // "Bearer <key>"
			secrets = append(secrets, key)
		}
	}
	for _, secret := range secrets {
		// A short one is a flag ("1", "true"), and would blank half the text.
		if len(secret) >= 6 {
			text = strings.ReplaceAll(text, secret, "•••")
		}
	}
	return text
}

// Said is an error as it may be shown: a line of it, without the server's keys.
func Said(err error, c core.MCPServer) error {
	return errors.New(clip(hidden(err.Error(), c), 300))
}

// clip is text as one line of a length to show.
func clip(text string, most int) string {
	text = strings.Join(strings.Fields(text), " ")
	if r := []rune(text); len(r) > most {
		return string(r[:most-1]) + "…"
	}
	return text
}

// withoutOwn leaves the app's own variables out: with them anything could drive
// the app.
func withoutOwn(env []string) []string {
	out := make([]string, 0, len(env))
	for _, kv := range env {
		if !strings.HasPrefix(kv, "QTERM_") {
			out = append(out, kv)
		}
	}
	return out
}

// redactingWriter hides a server's secrets in its stderr before the agent sees it.
type redactingWriter struct {
	w      io.Writer
	config core.MCPServer
	mu     sync.Mutex
	buf    bytes.Buffer
}

func newRedactingWriter(w io.Writer, config core.MCPServer) *redactingWriter {
	return &redactingWriter{w: w, config: config}
}

func (r *redactingWriter) Write(p []byte) (int, error) {
	if r.w == nil {
		return len(p), nil
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.buf.Write(p)
	for {
		b := r.buf.Bytes()
		nl := bytes.IndexByte(b, '\n')
		if nl < 0 {
			if r.buf.Len() < 64<<10 {
				break
			}
			line := r.buf.String()
			r.buf.Reset()
			_, err := io.WriteString(r.w, hidden(line, r.config))
			return len(p), err
		}
		line := string(b[:nl+1])
		r.buf.Next(nl + 1)
		if _, err := io.WriteString(r.w, hidden(line, r.config)); err != nil {
			return len(p), err
		}
	}
	return len(p), nil
}

func (r *redactingWriter) Flush() {
	if r.w == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.buf.Len() == 0 {
		return
	}
	rest := r.buf.String()
	r.buf.Reset()
	_, _ = io.WriteString(r.w, hidden(rest, r.config))
}

func homeDir() string {
	dir, _ := os.UserHomeDir()
	return dir
}
