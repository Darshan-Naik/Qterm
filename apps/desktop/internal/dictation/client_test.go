package dictation

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestService_StartViaStub(t *testing.T) {
	stub := buildStub(t)
	s := New()
	s.SetHelperPath(stub)
	defer s.Stop()

	got := make(chan Event, 4)
	s.SetOnEvent(func(ev Event) { got <- ev })

	if !s.Available() {
		t.Fatal("expected available")
	}
	start := s.Start()
	if !start.OK {
		t.Fatalf("start: %#v", start)
	}
	select {
	case ev := <-got:
		if ev.Type != "partial" && ev.Type != "final" {
			t.Fatalf("event %#v", ev)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("expected dictation event")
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
