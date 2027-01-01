// Package tailnettest stands in for Tailscale in tests: a `tailscale` on the
// PATH that answers from the test itself, and what the real one does between a
// device and the program it serves. Written after its command line and
// ipn/ipnlocal/serve.go, as of January 2027.
package tailnettest

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

// Name is this computer's on the made up network, and Owner who it belongs to.
const (
	Name  = "mac.tail1.ts.net"
	Owner = "ada@example.com"
)

// Config is what is served, as Tailscale writes it.
type Config struct {
	TCP         map[string]map[string]bool `json:",omitempty"`
	Web         map[string]Web             `json:",omitempty"`
	AllowFunnel map[string]bool            `json:",omitempty"`
}

type Web struct{ Handlers map[string]Handler }

type Handler struct{ Proxy string }

// Fake is the stand-in. It answers over http what its script is asked.
type Fake struct {
	mu     sync.Mutex
	status string
	served string
	refuse string
	ignore bool
	asked  []string
}

// New makes one that is signed in, with certificates and nothing served.
func New() *Fake { return &Fake{status: StatusOf(Name, Owner), served: "{}"} }

// Install puts one on the PATH.
func Install(t testing.TB) *Fake {
	t.Helper()
	f := New()
	at := httptest.NewServer(f)
	t.Cleanup(at.Close)
	dir := t.TempDir()
	if err := f.Script(dir, at.URL); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir+":"+os.Getenv("PATH"))
	return f
}

// Script writes its `tailscale` to dir, which asks it at address.
func (f *Fake) Script(dir, address string) error {
	return os.WriteFile(filepath.Join(dir, "tailscale"), []byte(`#!/bin/sh
answer=$(curl -s --noproxy '*' -w '\n%{http_code}' --data-binary "$*" '`+address+`')
said=$(printf '%s\n' "$answer" | sed '$d')
[ "${answer##*
}" = 200 ] && printf '%s\n' "$said" && exit 0
printf '%s\n' "$said" >&2
exit 1
`), 0o755)
}

// StatusOf is what `tailscale status --json` says of a computer in order.
func StatusOf(name, owner string) string {
	return fmt.Sprintf(`{"BackendState":"Running","CertDomains":[%q],"Self":{"DNSName":"%s.","UserID":7,"Online":true},"User":{"7":{"LoginName":%q}}}`, name, name, owner)
}

func (f *Fake) set(change func()) {
	f.mu.Lock()
	defer f.mu.Unlock()
	change()
}

// Status has it say something else of itself.
func (f *Fake) Status(answer string) { f.set(func() { f.status = answer }) }

// Serve sets what is served.
func (f *Fake) Serve(c Config) {
	raw, _ := json.Marshal(c)
	f.ServeRaw(string(raw))
}

// ServeRaw is Serve in words of the caller's.
func (f *Fake) ServeRaw(answer string) { f.set(func() { f.served = answer }) }

// Served is what is served now.
func (f *Fake) Served() (c Config) {
	f.set(func() { _ = json.Unmarshal([]byte(f.served), &c) })
	return c
}

// Refuse has it turn down `tailscale serve` in these words, until they are empty.
func (f *Fake) Refuse(words string) { f.set(func() { f.refuse = words }) }

// Ignore has it say yes to `tailscale serve` and do nothing.
func (f *Fake) Ignore() { f.set(func() { f.ignore = true }) }

// Asked are the commands it was given, a line each.
func (f *Fake) Asked() (all string) {
	f.set(func() { all = strings.Join(f.asked, "\n") })
	return all
}

func (f *Fake) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	line, _ := io.ReadAll(r.Body)
	f.mu.Lock()
	defer f.mu.Unlock()
	f.asked = append(f.asked, string(line))
	out, err := f.answer(string(line))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	_, _ = io.WriteString(w, out)
}

// answer is what `tailscale` would print, or complain of.
func (f *Fake) answer(line string) (string, error) {
	args := strings.Fields(line)
	switch {
	case line == "status --json":
		return f.status, nil
	case line == "serve status --json":
		return f.served, nil
	case len(args) < 2 || args[0] != "serve":
		return "", errors.New("not something the stand-in knows: " + line)
	case f.refuse != "":
		return "", errors.New(f.refuse)
	case f.ignore:
		return "", nil
	}
	port, mount, target, background := "443", "/", args[len(args)-1], false
	for _, arg := range args[1 : len(args)-1] {
		if v, ok := strings.CutPrefix(arg, "--https="); ok {
			port = v
		} else if v, ok := strings.CutPrefix(arg, "--set-path="); ok {
			mount = v
		} else if arg == "--bg" {
			background = true
		} else if arg != "--yes" {
			return "", errors.New("flag provided but not defined: " + arg)
		}
	}
	var c Config
	if err := json.Unmarshal([]byte(f.served), &c); err != nil {
		return "", err
	}
	at := Name + ":" + port
	if target == "off" {
		if _, ok := c.Web[at].Handlers[mount]; !ok {
			return "", errors.New("error: failed to remove web serve: handler does not exist")
		}
		delete(c.Web[at].Handlers, mount)
		if len(c.Web[at].Handlers) == 0 {
			delete(c.Web, at)
			delete(c.TCP, port)
			delete(c.AllowFunnel, at)
		}
	} else {
		if !background {
			return "", errors.New("the stand-in only serves in the background")
		}
		if c.Web == nil {
			c.Web = map[string]Web{}
		}
		if c.TCP == nil {
			c.TCP = map[string]map[string]bool{}
		}
		if c.Web[at].Handlers == nil {
			c.Web[at] = Web{Handlers: map[string]Handler{}}
		}
		c.Web[at].Handlers[mount] = Handler{Proxy: target}
		c.TCP[port] = map[string]bool{"HTTPS": true}
	}
	raw, err := json.Marshal(c)
	f.served = string(raw)
	return "", err
}

// From is who a request comes from: a device of Login's, a tagged one or one
// that isn't on the network when that is empty, and the internet with Funnel.
type From struct {
	Login  string
	Funnel bool
}

// Bring hands requests on as Tailscale does: under the name they were asked by,
// with who they are from, whatever they say of that themselves.
func Bring(target string, from func() From) http.Handler {
	to, _ := url.Parse(target)
	return &httputil.ReverseProxy{Rewrite: func(r *httputil.ProxyRequest) {
		r.SetURL(to)
		r.Out.Host = r.In.Host
		for name := range r.Out.Header {
			if strings.HasPrefix(strings.ReplaceAll(strings.ToLower(name), "_", "-"), "tailscale-") {
				delete(r.Out.Header, name)
			}
		}
		r.Out.Header.Set("X-Forwarded-Host", r.In.Host)
		r.Out.Header.Set("X-Forwarded-Proto", "https")
		switch who := from(); {
		case who.Funnel:
			r.Out.Header.Set("Tailscale-Funnel-Request", "?1")
		case who.Login != "":
			r.Out.Header.Set("Tailscale-User-Login", who.Login)
			r.Out.Header.Set("Tailscale-User-Name", "Somebody")
		}
	}}
}
