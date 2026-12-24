package lsp

import (
	"os"
	"path/filepath"
	"testing"
)

func writeJSON(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestProjectTypescriptFoundAtMonorepoRoot(t *testing.T) {
	root := t.TempDir()
	writeJSON(t, filepath.Join(root, "node_modules", "typescript", "package.json"), `{"version":"5.9.3"}`)
	writeJSON(t, filepath.Join(root, "node_modules", "typescript", "lib", "tsserver.js"), ``)
	app := filepath.Join(root, "apps", "web")
	if err := os.MkdirAll(app, 0o755); err != nil {
		t.Fatal(err)
	}
	ts := findProjectTypescript(app)
	if ts == nil || ts.major != 5 {
		t.Fatalf("got %+v", ts)
	}
	real, _ := filepath.EvalSymlinks(filepath.Join(root, "node_modules", "typescript"))
	if ts.dir != real {
		t.Fatalf("dir = %s, want %s", ts.dir, real)
	}
}

func TestProjectTypescriptNearestWins(t *testing.T) {
	root := t.TempDir()
	writeJSON(t, filepath.Join(root, "node_modules", "typescript", "package.json"), `{"version":"5.0.0"}`)
	app := filepath.Join(root, "app")
	writeJSON(t, filepath.Join(app, "node_modules", "typescript", "package.json"), `{"version":"6.0.1"}`)
	if ts := findProjectTypescript(app); ts == nil || ts.major != 6 {
		t.Fatalf("got %+v", ts)
	}
	if ts := findProjectTypescript(t.TempDir()); ts != nil {
		t.Fatalf("found TypeScript in an empty folder: %+v", ts)
	}
}

func TestNativeTscResolvedThroughPnpmStore(t *testing.T) {
	root := t.TempDir()
	store := filepath.Join(root, "node_modules", ".pnpm", "typescript@7.0.0", "node_modules")
	writeJSON(t, filepath.Join(store, "typescript", "package.json"), `{"version":"7.0.0"}`)
	platform := filepath.Join(store, "@typescript", "typescript-"+nodePlatformArch())
	writeJSON(t, filepath.Join(platform, "package.json"), `{}`)
	writeJSON(t, filepath.Join(platform, "lib", "tsc"), ``)
	if err := os.Symlink(filepath.Join(store, "typescript"), filepath.Join(root, "node_modules", "typescript")); err != nil {
		t.Fatal(err)
	}
	ts := findProjectTypescript(root)
	if ts == nil || ts.major != 7 {
		t.Fatalf("got %+v", ts)
	}
	got := nativeTsc(ts)
	want, _ := filepath.EvalSymlinks(filepath.Join(platform, "lib", "tsc"))
	if got != want {
		t.Fatalf("nativeTsc = %q, want %q", got, want)
	}
	spec, err := typescriptAdapter{}.resolve(resolveContext{projectPath: root, sharedDir: t.TempDir(), onProgress: func(string) {}})
	if err != nil {
		t.Fatal(err)
	}
	if spec.Command != got || len(spec.Args) != 2 || spec.Args[0] != "--lsp" {
		t.Fatalf("spec = %+v", spec)
	}
	if ok, _ := (typescriptAdapter{}).detect(root); !ok {
		t.Fatal("TS 7 project should be available")
	}
}

func TestProjectTypescriptFoundInWorkspacePackage(t *testing.T) {
	root := t.TempDir()
	writeJSON(t, filepath.Join(root, "apps", "docs", "package.json"), `{}`)
	writeJSON(t, filepath.Join(root, "packages", "ui", "node_modules", "typescript", "package.json"), `{"version":"5.9.3"}`)
	if ts := findProjectTypescript(root); ts == nil || ts.major != 5 {
		t.Fatalf("got %+v", ts)
	}
}

func TestLanguageIDForPath(t *testing.T) {
	for path, want := range map[string]string{
		"a.ts": "typescript", "a.mts": "typescript", "a.cts": "typescript", "A.TSX": "typescriptreact",
		"a.js": "javascript", "a.mjs": "javascript", "a.jsx": "javascriptreact", "a.txt": "",
	} {
		if got := LanguageIDForPath(path); got != want {
			t.Errorf("%s: got %q, want %q", path, got, want)
		}
	}
}

func TestJavaFilesGoToJdtls(t *testing.T) {
	if got := LanguageIDForPath("/p/src/Main.java"); got != "java" {
		t.Fatalf("language = %q", got)
	}
	if ad := adapterForLanguage("java"); ad == nil || ad.id() != "jdtls" {
		t.Fatalf("adapter = %v", ad)
	}
	dir := t.TempDir()
	if findByPrefix(dir, "org.eclipse.equinox.launcher_", ".jar") != "" {
		t.Fatal("found a jar in an empty folder")
	}
	writeJSON(t, filepath.Join(dir, "org.eclipse.equinox.launcher_1.6.900.jar"), "")
	if findByPrefix(dir, "org.eclipse.equinox.launcher_", ".jar") == "" {
		t.Fatal("launcher jar not found")
	}
}

func TestAProjectWithoutTypescriptRunsTheAppsCopy(t *testing.T) {
	shared, project := t.TempDir(), t.TempDir()
	at := filepath.Join(shared, "typescript-7", "node_modules")
	writeJSON(t, filepath.Join(at, "typescript", "package.json"), `{"version":"7.1.2"}`)
	native := filepath.Join(at, "@typescript", "typescript-"+nodePlatformArch())
	writeJSON(t, filepath.Join(native, "package.json"), `{}`)
	writeJSON(t, filepath.Join(native, "lib", "tsc"), "")

	spec, err := typescriptAdapter{}.resolve(resolveContext{projectPath: project, sharedDir: shared, onProgress: func(string) {}})
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Base(spec.Command) != "tsc" || len(spec.Args) == 0 || spec.Args[0] != "--lsp" {
		t.Fatalf("spec = %+v", spec)
	}
}
