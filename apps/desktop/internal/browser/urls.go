package browser

import (
	"fmt"
	"net/url"
	"path/filepath"
	"strings"
	"sync/atomic"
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

// NormalizeURL validates and canonicalizes a browser target. A tab may show
// the web, and local files inside a project the app has open (an HTML page
// the agent wrote); nothing else on disk.
func NormalizeURL(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", fmt.Errorf("Need a URL.")
	}
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme == "" || u.Host == "" && u.Scheme != "file" {
		return "", fmt.Errorf("That doesn’t look like a URL.")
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
