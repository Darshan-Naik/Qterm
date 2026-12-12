package browser

import (
	"fmt"
	"net/url"
	"path/filepath"
	"regexp"
	"strings"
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

// NormalizeURL validates and canonicalizes a browser target without checking
// where a file URL points; see CheckURL.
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
	case "http", "https", "file":
		return u.String(), nil
	default:
		return "", fmt.Errorf("Only http, https, and file URLs are allowed.")
	}
}

// CheckURL normalizes raw and, for a file URL, requires it to be inside one
// of roots (the open projects' folders). Nothing else on disk is reachable.
func CheckURL(raw string, roots []string) (string, error) {
	u, err := NormalizeURL(raw)
	if err != nil {
		return "", err
	}
	if !strings.HasPrefix(strings.ToLower(u), "file:") {
		return u, nil
	}
	parsed, err := url.Parse(u)
	if err != nil {
		return "", fmt.Errorf("That doesn't look like a URL.")
	}
	if !InsideRoots(parsed.Path, roots) {
		return "", fmt.Errorf("Only files inside an open project can be opened.")
	}
	return u, nil
}

// InsideRoots reports whether path is one of roots or below one.
func InsideRoots(path string, roots []string) bool {
	if path == "" {
		return false
	}
	target := filepath.Clean(path)
	for _, root := range roots {
		root = strings.TrimSpace(root)
		if root == "" {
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
func AllowedPage(raw string, roots []string, mainFrame bool) bool {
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
		return InsideRoots(u.Path, roots)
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
// working in callerProject.
func InScope(tabProject, callerProject string) bool {
	return tabProject == callerProject
}

// ScopedTab checks that tabID exists and belongs to callerProject, so an agent
// can only drive tabs of the project it works in. The error reads the same
// for a missing tab and someone else's, so tabs elsewhere stay invisible.
func (m *Manager) ScopedTab(tabID, callerProject string) error {
	if tabID == "" {
		return fmt.Errorf("Need a tabId. Use browser_list_tabs to see the open ones.")
	}
	project, ok := m.ProjectOf(tabID)
	if !ok || !InScope(project, callerProject) {
		return errNoTab(tabID)
	}
	return nil
}
