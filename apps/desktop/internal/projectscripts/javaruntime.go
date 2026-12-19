package projectscripts

import (
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Services pin different Java releases and a machine has one as its default
// `java`. Building a Java 8 service with a newer default fails in ways that
// look like code problems, so commands run with JAVA_HOME pointed at a
// matching JDK when one is installed, and the runner says so when not.

var majorVersion = regexp.MustCompile(`^(?:1\.)?(\d+)`)

// toMajor: "1.8" and "8" are the same release; otherwise the first number.
func toMajor(v string) int {
	m := majorVersion.FindStringSubmatch(strings.TrimSpace(v))
	if m == nil {
		return 0
	}
	n, _ := strconv.Atoi(m[1])
	return n
}

var leadingNonDigits = regexp.MustCompile(`^[^\d]*`)

var (
	sdkmanJava    = regexp.MustCompile(`(?m)^\s*java\s*=\s*(\S+)`)
	toolVersions  = regexp.MustCompile(`(?m)^\s*java\s+(\S+)`)
	gradleChain   = regexp.MustCompile(`JavaLanguageVersion\.of\(\s*(\d+)\s*\)`)
	gradleCompat  = regexp.MustCompile(`sourceCompatibility\s*=?\s*['"]?(?:JavaVersion\.VERSION_)?(\d+(?:[._]\d+)?)`)
	releaseFileRe = regexp.MustCompile(`(?m)^JAVA_VERSION="?([^"\n]+)"?`)
)

// requiredJavaMajor is the release a project declares, most explicit source
// first: a version-manager pin, then the build file. 0 when it says nothing.
func requiredJavaMajor(dir string) int {
	if v := readText(filepath.Join(dir, ".java-version")); v != "" {
		if n := toMajor(leadingNonDigits.ReplaceAllString(v, "")); n > 0 {
			return n
		}
	}
	if m := sdkmanJava.FindStringSubmatch(readText(filepath.Join(dir, ".sdkmanrc"))); m != nil {
		if n := toMajor(m[1]); n > 0 {
			return n
		}
	}
	if m := toolVersions.FindStringSubmatch(readText(filepath.Join(dir, ".tool-versions"))); m != nil {
		if n := toMajor(leadingNonDigits.ReplaceAllString(m[1], "")); n > 0 {
			return n
		}
	}
	if pom := readText(filepath.Join(dir, "pom.xml")); pom != "" {
		// The compiler plugin's properties in the order it prefers them; a
		// ${property} value names one of the others.
		for _, prop := range []string{"maven.compiler.release", "java.version", "maven.compiler.source", "maven.compiler.target"} {
			tag := regexp.QuoteMeta(prop)
			re := regexp.MustCompile(`<` + tag + `>\s*([^<$\s]+)\s*</` + tag + `>`)
			if m := re.FindStringSubmatch(pom); m != nil {
				if n := toMajor(m[1]); n > 0 {
					return n
				}
			}
		}
	}
	for _, f := range []string{"build.gradle", "build.gradle.kts"} {
		g := readText(filepath.Join(dir, f))
		if g == "" {
			continue
		}
		if m := gradleChain.FindStringSubmatch(g); m != nil {
			n, _ := strconv.Atoi(m[1])
			return n
		}
		if m := gradleCompat.FindStringSubmatch(g); m != nil {
			if n := toMajor(strings.Replace(m[1], "_", ".", 1)); n > 0 {
				return n
			}
		}
	}
	return 0
}

type jdk struct {
	home  string
	major int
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

// inspectJdk: a JDK home has bin/java and a release file naming its version.
func inspectJdk(home string) (jdk, bool) {
	if !exists(filepath.Join(home, "bin", "java")) {
		return jdk{}, false
	}
	m := releaseFileRe.FindStringSubmatch(readText(filepath.Join(home, "release")))
	if m == nil {
		return jdk{}, false
	}
	n := toMajor(m[1])
	return jdk{home: home, major: n}, n > 0
}

var homebrewJdk = regexp.MustCompile(`/openjdk(@[\d.]+)?$`)

// jdkHomeCandidates: everywhere a JDK commonly lands. macOS's java_home only
// knows the first two, so a Homebrew or sdkman JDK is invisible to it.
func jdkHomeCandidates() []string {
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

// A scan is a few dozen stats; cached briefly because the runner re-reads a
// project's scripts every time its menu opens.
const jdkCacheTTL = 30 * time.Second

var (
	jdkMu     sync.Mutex
	jdkCached []jdk
	jdkAt     time.Time
	// jdkCandidates is swapped in tests.
	jdkCandidates = jdkHomeCandidates
)

func installedJdks() []jdk {
	jdkMu.Lock()
	defer jdkMu.Unlock()
	if jdkCached != nil && time.Since(jdkAt) < jdkCacheTTL {
		return jdkCached
	}
	seen := map[string]bool{}
	found := []jdk{}
	for _, c := range jdkCandidates() {
		if seen[c] {
			continue
		}
		seen[c] = true
		if j, ok := inspectJdk(c); ok {
			found = append(found, j)
		}
	}
	jdkCached, jdkAt = found, time.Now()
	return found
}

type javaRuntime struct {
	major int
	// home is the JDK to run under; empty when none of that release is installed.
	home string
}

// resolveJavaRuntime is nil when the project declares no version (commands
// then use whatever `java` the shell resolves).
func resolveJavaRuntime(dir string) *javaRuntime {
	major := requiredJavaMajor(dir)
	if major == 0 {
		return nil
	}
	rt := &javaRuntime{major: major}
	for _, j := range installedJdks() {
		if j.major == major {
			rt.home = j.home
			break
		}
	}
	return rt
}
