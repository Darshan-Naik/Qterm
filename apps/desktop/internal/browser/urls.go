package browser

import (
	"fmt"
	"net/url"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"

	"qterm/internal/project"
)

// BlankURL is an empty tab.
const BlankURL = "about:blank"

var (
	// A dev server is plain http; nearly everything else is https.
	localHost = regexp.MustCompile(`(?i)^(localhost|[a-z0-9-]+\.localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[[0-9a-f:]+\])(:\d+)?(/|$|\?|#)`)
	// Something typed that reads as an address: a host with a dot or a port
	// and no spaces ("example.com/docs", "10.0.0.2:8080").
	looksLikeHost = regexp.MustCompile(`^[^\s/]+(\.[^\s/.]+|:\d+)(/\S*)?$`)
	hasScheme     = regexp.MustCompile(`(?i)^[a-z][a-z0-9+.-]*://`)
)

// fileRoots returns the folders a file:// page may come from: the projects
// the app has open. Unset means no local files at all.
var fileRoots atomic.Pointer[func() []string]

// SetFileRoots installs the source of folders file:// URLs are allowed under.
func SetFileRoots(fn func() []string) {
	if fn == nil {
		fileRoots.Store(nil)
		return
	}
	fileRoots.Store(&fn)
}

// SearchURL is a web search for the words typed in the address bar.
func SearchURL(query string) string {
	return "https://www.google.com/search?q=" + url.QueryEscape(strings.TrimSpace(query))
}

// ResolveInput turns what the user typed into the address bar into something
// to load: an address as given, a local path as a file URL, a host with the
// right scheme, or a web search for the words.
func ResolveInput(input string) string {
	text := strings.TrimSpace(input)
	switch {
	case text == "" || text == BlankURL:
		return BlankURL
	case hasScheme.MatchString(text):
		return text
	case strings.HasPrefix(text, "/"):
		return (&url.URL{Scheme: "file", Path: text}).String()
	case localHost.MatchString(text):
		return "http://" + text
	case looksLikeHost.MatchString(text):
		return "https://" + text
	default:
		return SearchURL(text)
	}
}

// NormalizeURL validates and canonicalizes a browser target. A tab may show
// the web, an empty page, and local files inside a project the app has open
// (an HTML page the agent wrote); nothing else on disk.
func NormalizeURL(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", fmt.Errorf("Need a URL.")
	}
	if raw == BlankURL {
		return raw, nil
	}
	if !hasScheme.MatchString(raw) {
		if strings.HasPrefix(raw, "/") {
			raw = (&url.URL{Scheme: "file", Path: raw}).String()
		} else if localHost.MatchString(raw) {
			raw = "http://" + raw
		} else {
			raw = "https://" + raw
		}
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme == "" || u.Host == "" && u.Scheme != "file" {
		return "", fmt.Errorf("That doesn't look like a URL.")
	}
	switch strings.ToLower(u.Scheme) {
	case "http", "https":
		return u.String(), nil
	case "file":
		if !insideAProject(u) {
			return "", fmt.Errorf("Only files inside a project can be opened.")
		}
		return u.String(), nil
	default:
		return "", fmt.Errorf("Only http, https, and file URLs are allowed.")
	}
}

func insideAProject(u *url.URL) bool {
	if u.Host != "" && !strings.EqualFold(u.Host, "localhost") {
		return false
	}
	if u.Path == "" || !filepath.IsAbs(u.Path) {
		return false
	}
	fn := fileRoots.Load()
	if fn == nil {
		return false
	}
	target := filepath.Clean(u.Path)
	for _, root := range (*fn)() {
		root = strings.TrimSpace(root)
		if root == "" || !filepath.IsAbs(root) {
			continue
		}
		root = filepath.Clean(root)
		if target == root || strings.HasPrefix(target, root+string(filepath.Separator)) {
			return true
		}
	}
	return false
}

// AllowedPage reports whether a tab may show raw as its page: the web, an
// empty page, and files inside an open project. Frames inside a page may
// also be data: or blob: documents the page made itself.
func AllowedPage(raw string, mainFrame bool) bool {
	if raw == "" || raw == BlankURL || strings.HasPrefix(raw, "about:") {
		return true
	}
	u, err := url.Parse(raw)
	if err != nil {
		return false
	}
	switch strings.ToLower(u.Scheme) {
	case "http", "https":
		return true
	case "file":
		return insideAProject(u)
	case "data", "blob":
		return !mainFrame
	default:
		return false
	}
}

// ExternalScheme reports whether raw is a link meant for another app
// (mailto:, tel:, an app's own scheme) rather than a page.
func ExternalScheme(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme == "" {
		return false
	}
	switch strings.ToLower(u.Scheme) {
	case "http", "https", "file", "about", "data", "blob", "javascript":
		return false
	default:
		return true
	}
}

// InScope reports whether a tab owned by tabProject may be used by a caller
// working in callerProject. No project is the home scope.
func InScope(tabProject, callerProject string) bool {
	return normProject(tabProject) == normProject(callerProject)
}

func normProject(id string) string {
	if id = strings.TrimSpace(id); id == "" {
		return project.HomeID
	}
	return id
}

// ScopedTab checks that tabID exists and belongs to callerProject, so an agent
// can only drive tabs of the project it works in. The error reads the same
// for a missing tab and someone else's, so tabs elsewhere stay invisible.
func (m *Manager) ScopedTab(tabID, callerProject string) error {
	if tabID == "" {
		return fmt.Errorf("Need a tabId. Use browser_list_tabs to see the open ones.")
	}
	owner, ok := m.ProjectOf(tabID)
	if !ok || !InScope(owner, callerProject) {
		return errNoTab(tabID)
	}
	return nil
}
