package projectscripts

import (
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"qterm/internal/jdk"
)

// Services pin different Java releases and a machine has one as its default
// `java`. Building a Java 8 service with a newer default fails in ways that
// look like code problems, so commands run with JAVA_HOME pointed at a
// matching JDK when one is installed, and the runner says so when not.

var leadingNonDigits = regexp.MustCompile(`^[^\d]*`)

var (
	sdkmanJava   = regexp.MustCompile(`(?m)^\s*java\s*=\s*(\S+)`)
	toolVersions = regexp.MustCompile(`(?m)^\s*java\s+(\S+)`)
	gradleChain  = regexp.MustCompile(`JavaLanguageVersion\.of\(\s*(\d+)\s*\)`)
	gradleCompat = regexp.MustCompile(`sourceCompatibility\s*=?\s*['"]?(?:JavaVersion\.VERSION_)?(\d+(?:[._]\d+)?)`)
)

// requiredJavaMajor is the release a project declares, most explicit source
// first: a version-manager pin, then the build file. 0 when it says nothing.
func requiredJavaMajor(dir string) int {
	if v := readText(filepath.Join(dir, ".java-version")); v != "" {
		if n := jdk.Major(leadingNonDigits.ReplaceAllString(v, "")); n > 0 {
			return n
		}
	}
	if m := sdkmanJava.FindStringSubmatch(readText(filepath.Join(dir, ".sdkmanrc"))); m != nil {
		if n := jdk.Major(m[1]); n > 0 {
			return n
		}
	}
	if m := toolVersions.FindStringSubmatch(readText(filepath.Join(dir, ".tool-versions"))); m != nil {
		if n := jdk.Major(leadingNonDigits.ReplaceAllString(m[1], "")); n > 0 {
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
				if n := jdk.Major(m[1]); n > 0 {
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
			if n := jdk.Major(strings.Replace(m[1], "_", ".", 1)); n > 0 {
				return n
			}
		}
	}
	return 0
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
	for _, j := range jdk.Installed() {
		if j.Major == major {
			rt.home = j.Home
			break
		}
	}
	return rt
}
