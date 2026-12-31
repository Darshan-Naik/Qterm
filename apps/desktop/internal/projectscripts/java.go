package projectscripts

import (
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

func hasMaven(dir string) bool { return exists(filepath.Join(dir, "pom.xml")) }
func hasGradle(dir string) bool {
	return exists(filepath.Join(dir, "build.gradle")) || exists(filepath.Join(dir, "build.gradle.kts"))
}

// readJava: Maven (pom.xml, checked first) or Gradle tasks through the
// project's wrapper when it has one, under the JDK the project asks for,
// with its launch configurations in front.
func readJava(dir string) *Scripts {
	maven := hasMaven(dir)
	if !maven && !hasGradle(dir) {
		return nil
	}
	rt := resolveJavaRuntime(dir)
	jdk := jdkAssignments(rt)
	under := func(cmd string) string { return wrapCommand(cmd, launchEnv{assignments: jdk}) }
	standard := func(tasks []Script) []Script {
		out := make([]Script, len(tasks))
		for i, t := range tasks {
			out[i] = Script{Name: t.Name, Command: under(t.Command)}
		}
		return out
	}
	if maven {
		mvn := "mvn"
		if exists(filepath.Join(dir, "mvnw")) {
			mvn = "./mvnw"
		}
		tasks := []Script{
			{Name: "run", Command: mvn + " spring-boot:run"},
			{Name: "compile", Command: mvn + " compile"},
			{Name: "test", Command: mvn + " test"},
			{Name: "package", Command: mvn + " package"},
			{Name: "verify", Command: mvn + " verify"},
		}
		return &Scripts{
			Kind:    "java",
			Badge:   "maven",
			Runtime: runtimeInfo(rt),
			Scripts: merge(javaLaunchScripts(dir, jdk, func(c launchConfig) *builtLaunch { return mavenLaunch(dir, mvn, c) }), standard(tasks)),
			Install: &Action{Label: "mvn install", Command: under(mvn + " install -DskipTests")},
			Clean:   &Action{Label: "mvn clean", Command: under(mvn + " clean")},
		}
	}
	gradle := "gradle"
	if exists(filepath.Join(dir, "gradlew")) {
		gradle = "./gradlew"
	}
	tasks := []Script{
		{Name: "bootRun", Command: gradle + " bootRun"},
		{Name: "build", Command: gradle + " build"},
		{Name: "test", Command: gradle + " test"},
		{Name: "assemble", Command: gradle + " assemble"},
	}
	return &Scripts{
		Kind:    "java",
		Badge:   "gradle",
		Runtime: runtimeInfo(rt),
		Scripts: merge(javaLaunchScripts(dir, jdk, func(c launchConfig) *builtLaunch { return gradleLaunch(gradle, c) }), standard(tasks)),
		Install: &Action{Label: "gradle build", Command: under(gradle + " build -x test")},
		Clean:   &Action{Label: "gradle clean", Command: under(gradle + " clean")},
	}
}

// jdkAssignments point JAVA_HOME and PATH at the project's JDK. PATH must
// expand at run time, so it is spelled out rather than quoted whole.
func jdkAssignments(rt *javaRuntime) []string {
	if rt == nil || rt.home == "" {
		return nil
	}
	return []string{
		envAssignment("JAVA_HOME", rt.home),
		"PATH=" + shq(filepath.Join(rt.home, "bin")) + `:"$PATH"`,
	}
}

func runtimeInfo(rt *javaRuntime) *Runtime {
	if rt == nil {
		return nil
	}
	r := &Runtime{Label: "Java " + strconv.Itoa(rt.major)}
	if rt.home != "" {
		r.Detail = rt.home
	} else {
		r.Missing = true
	}
	return r
}

type builtLaunch struct {
	command  string
	extraEnv []string
	before   []string
}

func joined(v interface{}) string { return strings.TrimSpace(strings.Join(asList(v), " ")) }

var (
	springParent = regexp.MustCompile(`<artifactId>spring-boot-starter-parent</artifactId>\s*<version>\s*(\d+)\.(\d+)`)
	moduleTag    = regexp.MustCompile(`<module>\s*([^<\s]+)\s*</module>`)
	parentBlock  = regexp.MustCompile(`(?s)<parent>.*?</parent>`)
	artifactTag  = regexp.MustCompile(`<artifactId>\s*([^<\s]+)\s*</artifactId>`)
)

// springBootVersion: the plugin renamed its run properties in 2.0 and
// switched from comma- to space-separated arguments in 2.2.
func springBootVersion(pom string) (int, int, bool) {
	m := springParent.FindStringSubmatch(pom)
	if m == nil {
		return 0, 0, false
	}
	major, _ := strconv.Atoi(m[1])
	minor, _ := strconv.Atoi(m[2])
	return major, minor, true
}

// moduleFor finds the module folder that builds artifactId projectName in a
// multi-module build.
func moduleFor(dir, pom, projectName string) string {
	projectName = strings.TrimSpace(projectName)
	if projectName == "" {
		return ""
	}
	for _, m := range moduleTag.FindAllStringSubmatch(pom, -1) {
		modulePom := parentBlock.ReplaceAllString(readText(filepath.Join(dir, m[1], "pom.xml")), "")
		if a := artifactTag.FindStringSubmatch(modulePom); a != nil && a[1] == projectName {
			return m[1]
		}
	}
	return ""
}

func mavenLaunch(dir, mvn string, c launchConfig) *builtLaunch {
	rootPom := readText(filepath.Join(dir, "pom.xml"))
	mainClass := strings.TrimSpace(c.str("mainClass"))
	args := joined(c.raw["args"])
	vmArgs := joined(c.raw["vmArgs"])
	module := moduleFor(dir, rootPom, c.str("projectName"))
	base := []string{mvn}
	var before []string
	modulePom := ""
	if module != "" {
		base = append(base, "-pl", shq(module))
		modulePom = readText(filepath.Join(dir, module, "pom.xml"))
		// Maven resolves a module's siblings from the local repository, not
		// their source: build and install what it depends on first.
		before = []string{mvn + " -pl " + shq(module) + " -am install -DskipTests"}
	}
	pom := modulePom + "\n" + rootPom
	if strings.Contains(pom, "spring-boot-maven-plugin") {
		major, minor, ok := springBootVersion(modulePom)
		if !ok {
			major, minor, ok = springBootVersion(rootPom)
		}
		legacy := ok && major < 2
		commas := ok && (legacy || (major == 2 && minor < 2))
		prefix := "spring-boot.run"
		if legacy {
			prefix = "run"
		}
		parts := append(append([]string{}, base...), "spring-boot:run")
		if mainClass != "" {
			if legacy {
				parts = append(parts, "-Dstart-class="+shq(mainClass))
			} else {
				parts = append(parts, "-Dspring-boot.run.main-class="+shq(mainClass))
			}
		}
		if args != "" {
			value := args
			if commas {
				value = strings.Join(strings.Fields(args), ",")
			}
			parts = append(parts, "-D"+prefix+".arguments="+shq(value))
		}
		if vmArgs != "" {
			parts = append(parts, "-D"+prefix+".jvmArguments="+shq(vmArgs))
		}
		return &builtLaunch{command: strings.Join(parts, " "), before: before}
	}
	// No Spring Boot plugin: exec:java runs in Maven's JVM, so JVM
	// arguments go through MAVEN_OPTS.
	if mainClass == "" {
		return nil
	}
	parts := append(append([]string{}, base...), "compile", "exec:java", "-Dexec.mainClass="+shq(mainClass))
	if args != "" {
		parts = append(parts, "-Dexec.args="+shq(args))
	}
	b := &builtLaunch{command: strings.Join(parts, " "), before: before}
	if vmArgs != "" {
		b.extraEnv = []string{envAssignment("MAVEN_OPTS", vmArgs)}
	}
	return b
}

func gradleLaunch(gradle string, c launchConfig) *builtLaunch {
	args := joined(c.raw["args"])
	vmArgs := joined(c.raw["vmArgs"])
	parts := []string{gradle, "bootRun"}
	if args != "" {
		parts = append(parts, "--args="+shq(args))
	}
	b := &builtLaunch{command: strings.Join(parts, " ")}
	// bootRun has no switch for JVM arguments; every JVM reads this.
	if vmArgs != "" {
		b.extraEnv = []string{envAssignment("JAVA_TOOL_OPTIONS", vmArgs)}
	}
	return b
}

func javaLaunchScripts(dir string, jdk []string, build func(launchConfig) *builtLaunch) []Script {
	var out []Script
	for _, c := range readLaunchConfigs(dir, "java") {
		if c.unresolved {
			continue
		}
		b := build(c)
		if b == nil {
			continue
		}
		e := c.env(dir)
		// The configuration's own env last, so it can override the JDK.
		assignments := append(append(append([]string{}, jdk...), b.extraEnv...), e.assignments...)
		e.assignments = assignments
		e.before = b.before
		out = append(out, Script{Name: c.name, Command: wrapCommand(b.command, e)})
	}
	return out
}
