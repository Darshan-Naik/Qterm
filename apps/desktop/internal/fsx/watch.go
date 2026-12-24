package fsx

import (
	"path"
	"strings"
	"sync/atomic"
)

var onChange atomic.Pointer[func(projectPath string)]

// OnChange sets who hears that files under a watched folder, or what git has
// recorded of them, changed. Bursts arrive as one call.
func OnChange(fn func(projectPath string)) { onChange.Store(&fn) }

func notifyChanged(projectPath string) {
	if fn := onChange.Load(); fn != nil && *fn != nil {
		(*fn)(projectPath)
	}
}

// Watch follows projectPath for OnChange. False when this system can't say
// when files change, and the caller has to look for itself.
func Watch(projectPath string) bool {
	if strings.TrimSpace(projectPath) == "" {
		return false
	}
	entry := getOrCreateEntry(projectPath)
	entry.mu.Lock()
	defer entry.mu.Unlock()
	return entry.watcher != nil
}

// isGitState reports whether relPath is where git keeps what a commit, a
// checkout or staging changes, as opposed to its objects, logs and locks.
func isGitState(relPath string) bool {
	rest, ok := strings.CutPrefix(relPath, ".git/")
	if !ok || strings.HasSuffix(rest, ".lock") {
		return false
	}
	if strings.HasPrefix(rest, "refs/") {
		return true
	}
	switch path.Clean(rest) {
	case "HEAD", "index", "packed-refs", "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD":
		return true
	}
	return false
}
