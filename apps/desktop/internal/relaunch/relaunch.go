// Package relaunch carries what the app was showing across a restart it makes
// itself, to install an update: it comes back as it was left. Only that
// restart. Opened by the user, the app starts as it always does.
package relaunch

import (
	"encoding/json"
	"os"
	"path/filepath"
	"time"
)

const (
	fileName = "relaunch.json"
	// ttl is how old a note may get: one past it belongs to a restart that
	// never happened.
	ttl = 10 * time.Minute
)

// As is how the window comes back.
type As string

const (
	Front     As = "front"
	Behind    As = "behind"
	Minimized As = "minimized"
	Hidden    As = "hidden"
)

// Page is an open browser tab.
type Page struct {
	ProjectID string `json:"projectId"`
	URL       string `json:"url"`
	Focused   bool   `json:"focused,omitempty"`
}

// Note is what one launch leaves for the next.
type Note struct {
	At     time.Time `json:"at"`
	Window As        `json:"window"`
	// Tabs is the workspace's own record of what is open.
	Tabs  json.RawMessage `json:"tabs,omitempty"`
	Pages []Page          `json:"pages,omitempty"`
}

// Leave writes the note, just before the app goes.
func Leave(dir string, n Note) error {
	data, err := json.Marshal(n)
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, fileName), data, 0o600)
}

// Take reads the note left for this launch and clears it, so no later launch
// follows it. The zero Note means there is none.
func Take(dir string, now time.Time) Note {
	path := filepath.Join(dir, fileName)
	data, err := os.ReadFile(path)
	if err != nil {
		return Note{}
	}
	_ = os.Remove(path)
	var n Note
	if json.Unmarshal(data, &n) != nil || now.Sub(n.At) > ttl || now.Before(n.At.Add(-ttl)) {
		return Note{}
	}
	return n
}

// Discard drops a note for a restart that isn't happening after all.
func Discard(dir string) { _ = os.Remove(filepath.Join(dir, fileName)) }
