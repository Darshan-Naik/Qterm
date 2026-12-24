package update

import (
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
