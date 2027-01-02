package update

import (
	"archive/tar"
	"archive/zip"
	"compress/gzip"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestAppBundleFromExecutable(t *testing.T) {
	path, ok := AppBundleFromExecutable("/Applications/Qterm.app/Contents/MacOS/q-term")
	if !ok || path != "/Applications/Qterm.app" {
		t.Fatalf("got %q %v", path, ok)
	}
	if _, ok := AppBundleFromExecutable("/usr/local/bin/q-term"); ok {
		t.Fatal("bare binary should not look like an app bundle")
	}
	nested, ok := AppBundleFromExecutable("/Users/me/Qterm.app/Contents/MacOS/q-term")
	if !ok || nested != "/Users/me/Qterm.app" {
		t.Fatalf("nested: %q %v", nested, ok)
	}
}

// runApplyScript runs the real helper with stand-ins for the disk image and
// the launcher: "mounting" copies image into place, and what gets opened is
// written down.
func runApplyScript(t *testing.T, image string, after After) (app, opened string, err error) {
	t.Helper()
	if _, lookErr := exec.LookPath("/usr/bin/ditto"); lookErr != nil {
		t.Skip("needs ditto")
	}
	dir := t.TempDir()
	app = filepath.Join(dir, "Qterm.app")
	write(t, filepath.Join(app, "Contents", "MacOS", "q-term"), "old")
	write(t, filepath.Join(app, "Contents", "gone-in-new"), "x")
	log := filepath.Join(dir, "opened")
	hdiutil := filepath.Join(dir, "hdiutil")
	write(t, hdiutil, "#!/bin/bash\n[[ $1 == attach ]] || exit 0\n[[ -d \"$6\" ]] || exit 1\ncp -R \"$6/\" \"$5\"\n")
	open := filepath.Join(dir, "open")
	write(t, open, "#!/bin/bash\necho \"$@\" >> '"+log+"'\n")
	script, werr := writeApplyScript(dir)
	if werr != nil {
		t.Fatal(werr)
	}
	done := exec.Command("true")
	if runErr := done.Run(); runErr != nil {
		t.Fatal(runErr)
	}
	cmd := exec.Command("/bin/bash", script, strconv.Itoa(done.Process.Pid), image, app, string(after))
	cmd.Env = append(os.Environ(), "QTERM_HDIUTIL="+hdiutil, "QTERM_OPEN="+open, "TMPDIR="+t.TempDir())
	out, err := cmd.CombinedOutput()
	t.Logf("helper: %s", out)
	b, _ := os.ReadFile(log)
	return app, strings.TrimSpace(string(b)), err
}

func write(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o755); err != nil {
		t.Fatal(err)
	}
}

func binary(t *testing.T, app string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(app, "Contents", "MacOS", "q-term"))
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestApplyScriptSwapsAndOpens(t *testing.T) {
	image := t.TempDir()
	write(t, filepath.Join(image, "Qterm.app", "Contents", "MacOS", "q-term"), "new")
	for after, want := range map[After]string{Open: "%s", OpenBehind: "-g %s", StayClosed: ""} {
		app, opened, err := runApplyScript(t, image, after)
		if err != nil || binary(t, app) != "new" {
			t.Fatalf("%s: %v, binary %q", after, err, binary(t, app))
		}
		if _, err := os.Stat(filepath.Join(app, "Contents", "gone-in-new")); err == nil {
			t.Fatalf("%s: a file the new version dropped is still there", after)
		}
		if left, _ := filepath.Glob(filepath.Join(app, ".qterm*")); len(left) > 0 {
			t.Fatalf("%s: left behind %v", after, left)
		}
		if exp := strings.ReplaceAll(want, "%s", app); opened != exp {
			t.Fatalf("%s: opened %q, want %q", after, opened, exp)
		}
	}
}

func TestApplyScriptKeepsTheOldVersionWhenItCannot(t *testing.T) {
	empty := t.TempDir()
	for name, image := range map[string]string{"no installer": filepath.Join(empty, "none"), "no app in it": empty} {
		app, opened, err := runApplyScript(t, image, Open)
		if err == nil || binary(t, app) != "old" || opened != app {
			t.Fatalf("%s: err %v, binary %q, opened %q", name, err, binary(t, app), opened)
		}
	}
}

func TestApplyWithoutInstaller(t *testing.T) {
	err := Apply("", Open)
	if err == nil {
		t.Fatal("expected error")
	}
	if !strings.Contains(err.Error(), "missing") && !strings.Contains(err.Error(), "Mac app") {
		t.Fatalf("err = %v", err)
	}
}

func TestWriteApplyScript(t *testing.T) {
	dir := t.TempDir()
	path, err := writeApplyScript(dir)
	if err != nil {
		t.Fatal(err)
	}
	body, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(string(body), "#!/bin/bash") {
		t.Fatalf("prefix: %q", body[:12])
	}
}

func TestInstallDirFromExecutable(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "q-term")
	write(t, exe, "bin")
	if _, ok := InstallDirFromExecutable(exe); ok {
		t.Fatal("should not match without VERSION marker")
	}
	write(t, filepath.Join(dir, "VERSION"), "2.12.12\n")
	got, ok := InstallDirFromExecutable(exe)
	if !ok || got != dir {
		t.Fatalf("got %q %v, want %q true", got, ok, dir)
	}
}

func makeLinuxArchive(t *testing.T, files map[string]string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "Qterm-linux-amd64.tar.gz")
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	gz := gzip.NewWriter(f)
	tw := tar.NewWriter(gz)
	for name, body := range files {
		hdr := &tar.Header{
			Name: name,
			Mode: 0o755,
			Size: int64(len(body)),
		}
		if err := tw.WriteHeader(hdr); err != nil {
			t.Fatal(err)
		}
		if _, err := tw.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := tw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := gz.Close(); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestVerifyTarGz(t *testing.T) {
	good := makeLinuxArchive(t, map[string]string{"qterm/q-term": "elf-binary", "qterm/VERSION": "2.12.13\n"})
	if err := verifyTarGz(good); err != nil {
		t.Fatalf("good archive failed: %v", err)
	}
	missing := makeLinuxArchive(t, map[string]string{"qterm/VERSION": "2.12.13\n"})
	if err := verifyTarGz(missing); err == nil {
		t.Fatal("archive without qterm/q-term should fail")
	}
	corrupt := filepath.Join(t.TempDir(), "bad.tar.gz")
	write(t, corrupt, "not-a-gzip")
	if err := verifyTarGz(corrupt); err == nil {
		t.Fatal("corrupt archive should fail")
	}
}

func makeWindowsArchive(t *testing.T, files map[string]string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "Qterm-windows-amd64.zip")
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(f)
	for name, body := range files {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestVerifyZip(t *testing.T) {
	good := makeWindowsArchive(t, map[string]string{"qterm/q-term.exe": "pe-binary", "qterm/VERSION": "2.13.1\n"})
	if err := verifyZip(good); err != nil {
		t.Fatalf("good zip failed: %v", err)
	}
	missing := makeWindowsArchive(t, map[string]string{"qterm/VERSION": "2.13.1\n"})
	if err := verifyZip(missing); err == nil {
		t.Fatal("zip without qterm/q-term.exe should fail")
	}
	corrupt := filepath.Join(t.TempDir(), "bad.zip")
	write(t, corrupt, "not-a-zip")
	if err := verifyZip(corrupt); err == nil {
		t.Fatal("corrupt zip should fail")
	}
}

func TestWriteWindowsApplyScript(t *testing.T) {
	dir := t.TempDir()
	path, err := writeWindowsApplyScript(dir)
	if err != nil {
		t.Fatal(err)
	}
	body, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(body), "Expand-Archive") || !strings.Contains(string(body), "q-term.exe") {
		t.Fatalf("unexpected ps1 script: %q", body)
	}
}

func TestLinuxApplyScriptSwapsAndRollsBack(t *testing.T) {
	run := func(archive string, after After) (appDir, launched string, err error) {
		dir := t.TempDir()
		appDir = filepath.Join(dir, "qterm")
		write(t, filepath.Join(appDir, "q-term"), "old")
		write(t, filepath.Join(appDir, "VERSION"), "1.0.0\n")
		write(t, filepath.Join(appDir, "gone-in-new"), "x")
		log := filepath.Join(dir, "launched")
		launch := filepath.Join(dir, "launch")
		write(t, launch, "#!/bin/bash\necho \"$@\" >> '"+log+"'\n")
		script, werr := writeLinuxApplyScript(dir)
		if werr != nil {
			t.Fatal(werr)
		}
		done := exec.Command("true")
		if rerr := done.Run(); rerr != nil {
			t.Fatal(rerr)
		}
		cmd := exec.Command("/bin/bash", script, strconv.Itoa(done.Process.Pid), archive, appDir, string(after))
		cmd.Env = append(os.Environ(), "QTERM_LAUNCH="+launch, "TMPDIR="+t.TempDir())
		out, err := cmd.CombinedOutput()
		t.Logf("linux helper: %s", out)
		b, _ := os.ReadFile(log)
		return appDir, strings.TrimSpace(string(b)), err
	}

	good := makeLinuxArchive(t, map[string]string{"qterm/q-term": "new", "qterm/VERSION": "2.0.0\n"})
	for _, after := range []After{Open, OpenBehind, StayClosed} {
		appDir, launched, err := run(good, after)
		if err != nil {
			t.Fatalf("%s: %v", after, err)
		}
		got, _ := os.ReadFile(filepath.Join(appDir, "q-term"))
		if string(got) != "new" {
			t.Fatalf("%s: binary %q, want new", after, got)
		}
		if _, err := os.Stat(filepath.Join(appDir, "gone-in-new")); err == nil {
			t.Fatalf("%s: stale file remained", after)
		}
		wantLaunch := filepath.Join(appDir, "q-term")
		if after == StayClosed {
			wantLaunch = ""
		}
		if launched != wantLaunch {
			t.Fatalf("%s: launched %q, want %q", after, launched, wantLaunch)
		}
	}

	bad := makeLinuxArchive(t, map[string]string{"qterm/VERSION": "2.0.0\n"})
	appDir, launched, err := run(bad, Open)
	if err == nil {
		t.Fatal("expected failure on archive missing q-term")
	}
	got, _ := os.ReadFile(filepath.Join(appDir, "q-term"))
	if string(got) != "old" {
		t.Fatalf("rollback failed: binary %q", got)
	}
	if launched != filepath.Join(appDir, "q-term") {
		t.Fatalf("rollback did not relaunch: %q", launched)
	}
}
