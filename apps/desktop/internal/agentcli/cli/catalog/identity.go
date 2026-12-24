package catalog

import (
	"context"
	"os/exec"
	"strings"
	"time"

	"qterm/internal/filecache"
)

// Some agents share a common name with an unrelated tool, so finding the name
// on PATH says little. Those are asked their version, once per binary: the
// answer stands until the file changes.

const versionTimeout = 3 * time.Second

var versions = filecache.New[string](16)

func (a adapter) isAgent(path string) bool {
	if a.spec.Version == nil {
		return true
	}
	said, _, ok := versions.Get(path, func() (string, bool) {
		ctx, cancel := context.WithTimeout(context.Background(), versionTimeout)
		defer cancel()
		out, _ := exec.CommandContext(ctx, path, "--version").Output()
		// Refusing the question is an answer; not getting to it isn't.
		return strings.TrimSpace(string(out)), ctx.Err() == nil
	})
	return ok && a.spec.Version.MatchString(said)
}
