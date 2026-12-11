package computeruse

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestService_ListAppsViaStub(t *testing.T) {
	stub := buildStub(t)
	s := New(t.TempDir())
	s.SetHelperPath(stub)
	defer s.Stop()

	if !s.Available() {
		t.Fatal("expected available")
	}
	out, err := s.Call("list_apps", nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := out["apps"]; !ok {
		t.Fatalf("got %#v", out)
	}
}

func TestService_BlockedKey(t *testing.T) {
	stub := buildStub(t)
	s := New(t.TempDir())
	s.SetHelperPath(stub)
	defer s.Stop()

	_, err := s.Call("key", map[string]any{"app": "x", "key": "cmd+q"})
	if err == nil {
		t.Fatal("expected block")
	}
}

func buildStub(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	out := filepath.Join(dir, "qterm-helper-stub")
	cmd := exec.Command("go", "build", "-o", out, "./cmd/qterm-helper-stub")
	cmd.Dir = filepath.Join("..", "..")
	cmd.Env = append(os.Environ(), "CGO_ENABLED=0")
	if b, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("build stub: %v\n%s", err, b)
	}
	return out
}
