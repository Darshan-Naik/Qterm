// Package jdk finds the Java installs on this machine. A machine often has
// several and one of them as its default `java`, which is rarely the one a
// given project or tool needs.
package jdk

import (
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// JDK is one install: its home folder and the release it is.
type JDK struct {
	Home  string
	Major int
}

// Java is the install's java binary.
func (j JDK) Java() string { return filepath.Join(j.Home, "bin", "java") }

var majorVersion = regexp.MustCompile(`^(?:1\.)?(\d+)`)

// Major reads the release out of a version: "1.8" and "8" are the same
// release; otherwise the first number. 0 when there is none.
func Major(v string) int {
	m := majorVersion.FindStringSubmatch(strings.TrimSpace(v))
	if m == nil {
		return 0
	}
	n, _ := strconv.Atoi(m[1])
	return n
}

var releaseFileRe = regexp.MustCompile(`(?m)^JAVA_VERSION="?([^"\n]+)"?`)

// Inspect reads the install at home: it has bin/java and a release file
// naming its version.
func Inspect(home string) (JDK, bool) {
	j := JDK{Home: home}
	if _, err := os.Stat(j.Java()); err != nil {
		return JDK{}, false
	}
	raw, err := os.ReadFile(filepath.Join(home, "release"))
	if err != nil {
		return JDK{}, false
	}
	m := releaseFileRe.FindSubmatch(raw)
	if m == nil {
		return JDK{}, false
	}
	j.Major = Major(string(m[1]))
	return j, j.Major > 0
}

// OfBinary is the install a java binary belongs to, following links. False
// for a version manager's shim or macOS's /usr/bin/java, which are not in one.
func OfBinary(java string) (JDK, bool) {
	if java == "" {
		return JDK{}, false
	}
	real, err := filepath.EvalSymlinks(java)
	if err != nil {
		return JDK{}, false
	}
	return Inspect(filepath.Dir(filepath.Dir(real)))
}

func subdirs(dir string) []string {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	out := make([]string, 0, len(entries))
	for _, e := range entries {
		if e.IsDir() || e.Type()&os.ModeSymlink != 0 {
			out = append(out, filepath.Join(dir, e.Name()))
		}
	}
	return out
}

var homebrewJdk = regexp.MustCompile(`/openjdk(@[\d.]+)?$`)

// homeCandidates: everywhere a JDK commonly lands. macOS's java_home only
// knows the first two, so a Homebrew or sdkman JDK is invisible to it.
func homeCandidates() []string {
	home, _ := os.UserHomeDir()
	var out []string
	for _, root := range []string{"/Library/Java/JavaVirtualMachines", filepath.Join(home, "Library/Java/JavaVirtualMachines")} {
		for _, b := range subdirs(root) {
			out = append(out, filepath.Join(b, "Contents", "Home"))
		}
	}
	for _, root := range []string{"/opt/homebrew/opt", "/usr/local/opt"} {
		for _, d := range subdirs(root) {
			if homebrewJdk.MatchString(d) {
				out = append(out, filepath.Join(d, "libexec", "openjdk.jdk", "Contents", "Home"))
			}
		}
	}
	for _, root := range []string{
		filepath.Join(home, ".sdkman/candidates/java"),
		filepath.Join(home, ".jenv/versions"),
		filepath.Join(home, ".asdf/installs/java"),
		filepath.Join(home, ".local/share/mise/installs/java"),
		"/usr/lib/jvm",
	} {
		out = append(out, subdirs(root)...)
	}
	return out
}

// A scan is a few dozen stats; cached briefly because callers ask again every
// time a menu opens.
const cacheTTL = 30 * time.Second

var (
	mu       sync.Mutex
	cached   []JDK
	cachedAt time.Time
	// candidates is swapped in tests.
	candidates = homeCandidates
)

// Installed is every JDK found on this machine.
func Installed() []JDK {
	mu.Lock()
	defer mu.Unlock()
	if cached != nil && time.Since(cachedAt) < cacheTTL {
		return cached
	}
	seen := map[string]bool{}
	found := []JDK{}
	for _, c := range candidates() {
		if seen[c] {
			continue
		}
		seen[c] = true
		if j, ok := Inspect(c); ok {
			found = append(found, j)
		}
	}
	cached, cachedAt = found, time.Now()
	return found
}

// SetCandidatesForTest makes Installed look only in homes, and returns what
// puts the machine's own back.
func SetCandidatesForTest(homes ...string) (restore func()) {
	mu.Lock()
	defer mu.Unlock()
	prev := candidates
	candidates, cached = func() []string { return homes }, nil
	return func() {
		mu.Lock()
		defer mu.Unlock()
		candidates, cached = prev, nil
	}
}
