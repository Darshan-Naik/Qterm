package browser

import (
	"fmt"
	"net/url"
	"strings"
)

// NormalizeURL validates and canonicalizes a browser target.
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
	case "http", "https", "file":
		return u.String(), nil
	default:
		return "", fmt.Errorf("Only http, https, and file URLs are allowed.")
	}
}
