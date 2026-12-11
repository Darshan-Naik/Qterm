package appwin

import "strings"

// Stable window names for the multi-window foundation.
// Create windows lazily via Registry.Ensure; only Main is required at startup.
const (
	Main   = "main"
	Review = "review"
	Prompt = "prompt"

	// BrowserPrefix names in-app browser tab webviews as browser:<tabID>.
	BrowserPrefix = "browser:"
)

// BrowserTab returns the named-window id for a browser tab.
func BrowserTab(tabID string) string {
	tabID = strings.TrimSpace(tabID)
	if tabID == "" {
		return ""
	}
	return BrowserPrefix + tabID
}

// ParseBrowserTab extracts a tab id from a named browser window, if any.
func ParseBrowserTab(name string) (tabID string, ok bool) {
	if !strings.HasPrefix(name, BrowserPrefix) {
		return "", false
	}
	tabID = strings.TrimPrefix(name, BrowserPrefix)
	if tabID == "" {
		return "", false
	}
	return tabID, true
}
