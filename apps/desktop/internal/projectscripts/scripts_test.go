package projectscripts

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/jdk"
)

func write(t *testing.T, dir, name, body string) {
	t.Helper()
	p := filepath.Join(dir, name)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func names(s *Scripts) []string {
	var out []string
	for _, x := range s.Scripts {
		out = append(out, x.Name)
	}
	return out
}

func command(s *Scripts, name string) string {
	for _, x := range s.Scripts {
		if x.Name == name {
			return x.Command
		}
	}
	return ""
}

func TestNodeScriptsKeepOrderAndHonourOverride(t *testing.T) {
	dir := t.TempDir()
	write(t, dir, "package.json", `{"scripts":{"dev":"vite","build":"tsc","weird name":"x","empty":""}}`)
	write(t, dir, "yarn.lock", "")
	s := Read(dir, "")
	if s.Kind != "nodejs" || s.PackageManager != "yarn" || s.DetectedPackageManager != "yarn" {
		t.Fatalf("got %+v", s)
	}
	if got := strings.Join(names(s), ","); got != "dev,build,weird name" {
		t.Fatalf("order = %s", got)
	}
	if command(s, "weird name") != `yarn run 'weird name'` || s.Install.Command != "yarn install" {
		t.Fatalf("commands = %+v %+v", s.Scripts, s.Install)
	}
	s = Read(dir, "pnpm")
	if s.PackageManager != "pnpm" || s.DetectedPackageManager != "yarn" || command(s, "dev") != "pnpm run dev" {
		t.Fatalf("override = %+v", s)
	}
	write(t, dir, "package.json", `{"packageManager":"bun@1.1.0","scripts":{"dev":"x"}}`)
	if s = Read(dir, ""); s.PackageManager != "bun" {
		t.Fatalf("declared = %s", s.PackageManager)
	}
}

func TestGoMergesLaunchMakefileAndStandard(t *testing.T) {
	dir := t.TempDir()
	write(t, dir, "go.mod", "module x\n")
	write(t, dir, "Makefile", "run:\n\tgo run .\nVAR := 1\n%.o: %.c\nlint:\n")
	write(t, dir, ".vscode/launch.json", `{
  // Generated
  "version": "0.2.0",
  "configurations": [
    {
      "name": "API",
      "type": "go",
      "request": "launch",
      "program": "${workspaceFolder}/cmd/api", /* entry */
      "args": ["--port", "8080"],
      "env": {"APP_ENV": "local"},
      "envFile": "${workspaceFolder}/.env",
    },
    {"name": "Attach", "type": "go", "request": "attach"},
    {"name": "Current", "type": "go", "request": "launch", "program": "${file}"},
    {"name": "Remote", "type": "go", "request": "launch", "mode": "remote"},
  ],
}`)
	s := Read(dir, "")
	if s.Kind != "go" {
		t.Fatalf("kind = %s", s.Kind)
	}
	if got := strings.Join(names(s), ","); got != "API,run,lint,build,test,vet" {
		t.Fatalf("names = %s", got)
	}
	want := "sh -c 'if [ -f " + dir + "/.env ]; then set -a; . " + dir + "/.env; set +a; fi; export APP_ENV=local; exec go run ./cmd/api --port 8080'"
	if got := command(s, "API"); got != want {
		t.Fatalf("API = %s\nwant  %s", got, want)
	}
	if command(s, "run") != "make run" || s.Install.Command != "go mod download" {
		t.Fatalf("got %+v", s)
	}
}

func TestJavaMavenMultiModuleLaunch(t *testing.T) {
	jdkHome := t.TempDir()
	write(t, jdkHome, "bin/java", "")
	write(t, jdkHome, "release", `JAVA_VERSION="1.8.0_392"`+"\n")
	t.Cleanup(jdk.SetCandidatesForTest(jdkHome))

	dir := t.TempDir()
	write(t, dir, "pom.xml", `<project><artifactId>root</artifactId>
<parent><artifactId>spring-boot-starter-parent</artifactId><version>2.7.1</version></parent>
<properties><java.version>1.8</java.version></properties>
<modules><module>api</module></modules></project>`)
	write(t, dir, "api/pom.xml", `<project><parent><artifactId>root</artifactId></parent><artifactId>api-svc</artifactId>
<build><plugins><plugin><artifactId>spring-boot-maven-plugin</artifactId></plugin></plugins></build></project>`)
	write(t, dir, "mvnw", "")
	write(t, dir, ".vscode/launch.json", `{"configurations":[{"type":"java","name":"Api","request":"launch",
"mainClass":"com.x.App","projectName":"api-svc","args":"--spring.profiles.active=local","vmArgs":["-Xmx1g"]}]}`)
	s := Read(dir, "")
	if s.Kind != "java" || s.Badge != "maven" || s.Runtime == nil || s.Runtime.Label != "Java 8" || s.Runtime.Missing {
		t.Fatalf("got %+v runtime %+v", s, s.Runtime)
	}
	got := command(s, "Api")
	for _, part := range []string{
		"export JAVA_HOME=" + jdkHome,
		"./mvnw -pl api -am install -DskipTests || exit 1",
		"exec ./mvnw -pl api spring-boot:run -Dspring-boot.run.main-class=com.x.App",
		"-Dspring-boot.run.arguments=",
		"--spring.profiles.active=local",
		"-Dspring-boot.run.jvmArguments=-Xmx1g",
	} {
		if !strings.Contains(got, part) {
			t.Fatalf("Api command missing %q:\n%s", part, got)
		}
	}
	if !strings.HasPrefix(command(s, "compile"), "env JAVA_HOME=") || !strings.HasSuffix(command(s, "compile"), "./mvnw compile") {
		t.Fatalf("compile = %s", command(s, "compile"))
	}
	if !strings.HasSuffix(s.Install.Command, "./mvnw install -DskipTests") || !strings.HasSuffix(s.Clean.Command, "./mvnw clean") {
		t.Fatalf("install/clean = %+v %+v", s.Install, s.Clean)
	}
}

func TestJavaRuntimeMissingAndGradle(t *testing.T) {
	t.Cleanup(jdk.SetCandidatesForTest())
	dir := t.TempDir()
	write(t, dir, "build.gradle.kts", "java { toolchain { languageVersion.set(JavaLanguageVersion.of(17)) } }")
	write(t, dir, "gradlew", "")
	s := Read(dir, "")
	if s.Badge != "gradle" || s.Runtime == nil || !s.Runtime.Missing || s.Runtime.Label != "Java 17" {
		t.Fatalf("got %+v %+v", s, s.Runtime)
	}
	if command(s, "bootRun") != "./gradlew bootRun" {
		t.Fatalf("bootRun = %s", command(s, "bootRun"))
	}
}

func TestRequiredJavaMajorSources(t *testing.T) {
	cases := map[string][2]string{
		".java-version":  {".java-version", "11.0.2\n"},
		".sdkmanrc":      {".sdkmanrc", "java=21.0.1-tem\n"},
		".tool-versions": {".tool-versions", "nodejs 20\njava corretto-17.0.9\n"},
		"release":        {"pom.xml", "<maven.compiler.release>21</maven.compiler.release>"},
	}
	want := map[string]int{".java-version": 11, ".sdkmanrc": 21, ".tool-versions": 17, "release": 21}
	for name, c := range cases {
		dir := t.TempDir()
		write(t, dir, c[0], c[1])
		if got := requiredJavaMajor(dir); got != want[name] {
			t.Errorf("%s: got %d want %d", name, got, want[name])
		}
	}
}

func TestSkipDirs(t *testing.T) {
	dir := t.TempDir()
	write(t, dir, "pom.xml", "<project/>")
	if got := strings.Join(SkipDirs(dir), ","); got != "target,build,.gradle" {
		t.Fatalf("got %s", got)
	}
	if Read(t.TempDir(), "") != nil {
		t.Fatal("empty folder should have no scripts")
	}
}

func TestTaskfile(t *testing.T) {
	dir := t.TempDir()
	write := func(name, body string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("Taskfile.yml", `version: '3'
vars:
  NAME: x
tasks: # everything
  # a comment
  build:
    cmds:
      - go build
  "docs:serve":
    deps: [build]
  test: go test ./...
  build:
    cmds: []
includes:
  other: ./other
`)
	s := Read(dir, "")
	if s == nil || s.Kind != "task" {
		t.Fatalf("got %+v", s)
	}
	names := func(s *Scripts) string {
		var out []string
		for _, x := range s.Scripts {
			out = append(out, x.Command)
		}
		return strings.Join(out, ",")
	}
	if got := names(s); got != "task build,task docs:serve,task test" {
		t.Fatalf("got %s", got)
	}
	// Beside another toolchain, whose own script keeps a name both have.
	write("package.json", `{"scripts":{"build":"vite build"}}`)
	if got := names(Read(dir, "")); got != "npm run build,task docs:serve,task test" {
		t.Fatalf("got %s", got)
	}
}

func TestCustomScriptsComeFirstAndWinTheirName(t *testing.T) {
	found := &Scripts{Kind: "nodejs", Scripts: []Script{{Name: "dev", Command: "pnpm dev"}, {Name: "build", Command: "pnpm build"}}}
	got := WithCustom(found, []Script{
		{CustomID: "c1", Name: "deploy", Command: "./deploy.sh"},
		{CustomID: "c2", Name: "dev", Command: "pnpm dev --port 3001"},
	})
	if strings.Join(names(got), ",") != "deploy,dev,build" || command(got, "dev") != "pnpm dev --port 3001" {
		t.Fatalf("got %+v", got.Scripts)
	}
	if got.Scripts[1].CustomID != "c2" || got.Scripts[2].CustomID != "" {
		t.Fatalf("custom ids %+v", got.Scripts)
	}
	if only := WithCustom(nil, []Script{{CustomID: "c1", Name: "start", Command: "python3 server.py"}}); command(only, "start") == "" {
		t.Fatal("a folder with nothing else to run has the user's own")
	}
	if WithCustom(nil, nil) != nil {
		t.Fatal("nothing to run is nil")
	}
}
