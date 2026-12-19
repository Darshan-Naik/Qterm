package core

import (
	"bytes"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// PluginUpdate is what a marketplace now offers for one installed plugin.
type PluginUpdate struct {
	Ref             string `json:"ref"` // plugin id as the tools list shows it (name@marketplace)
	LatestVersion   string `json:"latestVersion"`
	UpdateAvailable bool   `json:"updateAvailable"`
}

// PluginUpdateChecker is implemented by adapters that can tell whether an
// installed plugin has a newer version. A plugin whose newest version can't
// be found is left out, never reported as current.
type PluginUpdateChecker interface {
	CheckPluginUpdates() ([]PluginUpdate, error)
}

// MarketplaceRefresher is implemented by adapters that can refresh every
// marketplace catalog in one go.
type MarketplaceRefresher interface {
	RefreshMarketplaces() error
}

const (
	gitShortTimeout = 15 * time.Second
	gitFetchTimeout = 45 * time.Second
)

// git runs a read-only git command in root. Credentials are never prompted
// for: a private remote without them just fails, and the caller falls back.
func git(root string, timeout time.Duration, args ...string) ([]byte, bool) {
	EnsureUserPath()
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "git", append([]string{"-C", root}, args...)...)
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "GIT_ASKPASS=", "SSH_ASKPASS=")
	var out bytes.Buffer
	cmd.Stdout = &out
	if err := cmd.Run(); err != nil {
		return nil, false
	}
	return out.Bytes(), true
}

// SnapshotReader reads a file from a marketplace snapshot by its path inside it.
type SnapshotReader func(rel string) []byte

func cleanRel(p string) string {
	p = filepath.ToSlash(strings.TrimSpace(p))
	p = strings.TrimPrefix(p, "./")
	return strings.TrimRight(p, "/")
}

// MarketplaceReader reads a marketplace as its upstream has it now. A git
// clone is fetched (remote refs only: the checkout and the plugins installed
// from it stay as they are) and read at its upstream branch; anything else,
// or a clone that can't be fetched, is read from disk.
func MarketplaceReader(root string) SnapshotReader {
	fromDisk := func(rel string) []byte {
		b, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(cleanRel(rel))))
		if err != nil {
			return nil
		}
		return b
	}
	if _, ok := git(root, gitShortTimeout, "rev-parse", "--git-dir"); !ok {
		return fromDisk
	}
	git(root, gitFetchTimeout, "fetch", "--quiet", "--no-tags")
	ref := GitUpstreamRef(root)
	if ref == "" {
		return fromDisk
	}
	return func(rel string) []byte {
		out, ok := git(root, gitShortTimeout, "show", ref+":"+cleanRel(rel))
		if !ok {
			return nil
		}
		return out
	}
}

// GitUpstreamRef is the clone's tracking branch, else origin's default
// branch, else "".
func GitUpstreamRef(root string) string {
	if out, ok := git(root, gitShortTimeout, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"); ok {
		if name := strings.TrimSpace(string(out)); name != "" && !strings.Contains(name, " ") {
			return name
		}
	}
	if out, ok := git(root, gitShortTimeout, "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"); ok {
		return strings.TrimSpace(string(out))
	}
	return ""
}

// GitFetch refreshes a clone's remote refs; failures are ignored.
func GitFetch(root string) {
	git(root, gitFetchTimeout, "fetch", "--quiet")
}

// GitShowAt reads a file at ref in a clone.
func GitShowAt(root, ref, rel string) []byte {
	out, ok := git(root, gitShortTimeout, "show", ref+":"+cleanRel(rel))
	if !ok {
		return nil
	}
	return out
}

// ComparableVersion is false for versions that can't be compared, like the
// literal "unknown" some CLIs record for a manifest without one.
func ComparableVersion(v string) bool {
	v = strings.TrimSpace(v)
	return v != "" && !strings.EqualFold(v, "unknown")
}

// VersionNewer reports whether latest is newer than current. Dotted numbers
// compare numerically and never flag a downgrade; anything else counts as
// newer when it differs, so a changed pin still shows.
func VersionNewer(latest, current string) bool {
	latest = strings.TrimPrefix(strings.TrimSpace(latest), "v")
	current = strings.TrimPrefix(strings.TrimSpace(current), "v")
	if latest == current {
		return false
	}
	lp, lok := numericParts(latest)
	cp, cok := numericParts(current)
	if !lok || !cok {
		return true
	}
	for i := 0; i < len(lp) || i < len(cp); i++ {
		var a, b int
		if i < len(lp) {
			a = lp[i]
		}
		if i < len(cp) {
			b = cp[i]
		}
		if a != b {
			return a > b
		}
	}
	return false
}

func numericParts(v string) ([]int, bool) {
	parts := strings.Split(v, ".")
	out := make([]int, 0, len(parts))
	for _, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil {
			return nil, false
		}
		out = append(out, n)
	}
	return out, true
}
