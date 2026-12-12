package helperproc

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestClient_CallStub(t *testing.T) {
	stub := buildStub(t)
	c := &Client{Name: "Stub", Path: stub, Timeout: 5 * time.Second}
	defer c.Stop()

	out, err := c.Call("list_apps", nil)
	if err != nil {
		t.Fatal(err)
	}
	apps, ok := out["apps"].([]any)
	if !ok {
		t.Fatalf("got %#v", out)
	}
	if len(apps) != 0 {
		t.Fatalf("expected empty apps, got %#v", apps)
	}

	_, err = c.Call("click", map[string]any{"app": "Finder"})
	if err == nil {
		t.Fatal("expected unsupported")
	}
	he, ok := err.(*Error)
	if !ok || he.Code != "unsupported" {
		t.Fatalf("got %#v", err)
	}
}

func buildStub(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	out := filepath.Join(dir, "qterm-helper-stub")
	cmd := exec.Command("go", "build", "-o", out, "./cmd/qterm-helper-stub")
	cmd.Dir = filepath.Join("..", "..")
	cmd.Env = append(os.Environ(), "CGO_ENABLED=0")
	if outBytes, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("build stub: %v\n%s", err, outBytes)
	}
	return out
}
