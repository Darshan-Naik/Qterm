// Package deeplink parses qterm:// URLs into in-app actions.
//
// Routes are a table keyed by the URL's host, so a new one is one Register
// call (and one case where the app acts on its Kind):
//
//	qterm://open?path=/abs/dir                  add (or select) a project
//	qterm://new?path=/abs/dir&prompt=…&agent=…  a new session there, optionally with a prompt
//	qterm://session/<id>                        bring a session forward
//	qterm://project/<id>                        select a project
//	qterm://panel/<review|diff|browser|session>?projectId=&sessionId=
//	qterm://extension/<id>                     an app extension on the Extensions page
//	qterm://extension/install?url=<https zip or GitHub page>
package deeplink

import (
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// Scheme is the URL scheme the app registers.
const Scheme = "qterm"

// MaxPromptChars caps a prompt carried by a link.
const MaxPromptChars = 20_000

// Action is one deep-link target the app can honor.
type Action struct {
	Kind      string `json:"kind"` // session | project | panel | open | new | …
	SessionID string `json:"sessionId,omitempty"`
	ProjectID string `json:"projectId,omitempty"`
	Panel     string `json:"panel,omitempty"`
	Path      string `json:"path,omitempty"`   // open / new: absolute folder
	Prompt    string `json:"prompt,omitempty"` // new: first message
	Agent     string `json:"agent,omitempty"`  // new: adapter id
	Target    string `json:"target,omitempty"` // free slot for added routes (an id, a URL)
	// Extension is an app extension id (kind extension).
	Extension string `json:"extension,omitempty"`
	// URL is what to install (kind extension-install).
	URL string `json:"url,omitempty"`
	Raw string `json:"raw,omitempty"`
}

// Route parses one host's links. parts are the path segments after the host.
type Route func(u *url.URL, parts []string) (Action, bool)

var (
	routesMu sync.RWMutex
	routes   = map[string]Route{}
)

// Register adds (or replaces) the route for a host.
func Register(host string, r Route) {
	routesMu.Lock()
	routes[strings.ToLower(host)] = r
	routesMu.Unlock()
}

func init() {
	Register("session", idRoute("session", func(a *Action, id string) { a.SessionID = id }))
	Register("project", idRoute("project", func(a *Action, id string) { a.ProjectID = id }))
	Register("panel", parsePanel)
	Register("orchestrator", idRoute("orchestrator", func(a *Action, id string) { a.Target = id }))
	schedule := idRoute("schedule", func(a *Action, id string) { a.Target = id })
	Register("schedule", schedule)
	Register("automation", schedule) // links from before the rename
	Register("extension", parseExtension)
	Register("open", func(u *url.URL, _ []string) (Action, bool) {
		path := ExpandPath(u.Query().Get("path"))
		return Action{Kind: "open", Path: path}, path != ""
	})
	Register("new", func(u *url.URL, _ []string) (Action, bool) {
		q := u.Query()
		path := ExpandPath(q.Get("path"))
		prompt := strings.TrimSpace(q.Get("prompt"))
		if r := []rune(prompt); len(r) > MaxPromptChars {
			prompt = string(r[:MaxPromptChars])
		}
		return Action{Kind: "new", Path: path, Prompt: prompt, Agent: strings.TrimSpace(q.Get("agent"))}, path != ""
	})
}

func idRoute(kind string, set func(*Action, string)) Route {
	return func(u *url.URL, parts []string) (Action, bool) {
		id := first(parts)
		if id == "" {
			id = strings.TrimSpace(u.Query().Get("id"))
		}
		if id == "" {
			return Action{}, false
		}
		a := Action{Kind: kind}
		set(&a, id)
		return a, true
	}
}

func parsePanel(u *url.URL, parts []string) (Action, bool) {
	panel := first(parts)
	if panel == "" {
		panel = strings.TrimSpace(u.Query().Get("kind"))
	}
	panel = strings.ToLower(panel)
	switch panel {
	case "review", "diff", "browser", "session":
		return Action{
			Kind:      "panel",
			Panel:     panel,
			ProjectID: strings.TrimSpace(u.Query().Get("projectId")),
			SessionID: strings.TrimSpace(u.Query().Get("sessionId")),
		}, true
	default:
		return Action{}, false
	}
}

func parseExtension(u *url.URL, parts []string) (Action, bool) {
	id := first(parts)
	if id == "install" {
		target := strings.TrimSpace(u.Query().Get("url"))
		if !strings.HasPrefix(strings.ToLower(target), "https://") {
			return Action{}, false
		}
		return Action{Kind: "extension-install", URL: target}, true
	}
	if id == "" {
		return Action{}, false
	}
	return Action{Kind: "extension", Extension: id}, true
}

// IsLink reports whether s is a qterm:// URL.
func IsLink(s string) bool {
	return strings.HasPrefix(strings.ToLower(strings.TrimSpace(s)), Scheme+"://")
}

// Parse turns a qterm:// URL (or bare path) into an Action.
func Parse(raw string) (Action, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return Action{}, false
	}
	u, err := url.Parse(raw)
	if err != nil || u == nil {
		return Action{}, false
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "" && scheme != Scheme {
		return Action{}, false
	}
	host := strings.ToLower(strings.Trim(u.Host, "/"))
	parts := splitPath(strings.Trim(u.Path, "/"))
	if host == "" && len(parts) >= 1 {
		// qterm:/session/id or a path-only form.
		host, parts = strings.ToLower(parts[0]), parts[1:]
	}
	routesMu.RLock()
	route := routes[host]
	routesMu.RUnlock()
	if route == nil {
		return Action{}, false
	}
	a, ok := route(u, parts)
	if !ok {
		return Action{}, false
	}
	a.Raw = raw
	return a, true
}

// ExpandPath takes ~ and ~/… as the home folder; anything else must be absolute.
func ExpandPath(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	if raw == "~" || strings.HasPrefix(raw, "~/") {
		home, err := os.UserHomeDir()
		if err != nil {
			return ""
		}
		return filepath.Join(home, strings.TrimPrefix(raw[1:], "/"))
	}
	if !filepath.IsAbs(raw) {
		return ""
	}
	return filepath.Clean(raw)
}

func splitPath(path string) []string {
	if path == "" {
		return nil
	}
	raw := strings.Split(path, "/")
	out := make([]string, 0, len(raw))
	for _, p := range raw {
		p = strings.TrimSpace(p)
		if p != "" {
			out = append(out, p)
		}
	}
	return out
}

func first(parts []string) string {
	if len(parts) == 0 {
		return ""
	}
	return parts[0]
}
