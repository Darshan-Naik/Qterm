package core

import (
	"strings"
	"testing"
)

type fakeAdapter struct {
	Adapter
	present bool
	install string
}

func (fakeAdapter) Name() string       { return "Fake Agent" }
func (fakeAdapter) Binaries() []string { return []string{"fake-agent"} }
func (f fakeAdapter) Available() (string, bool) {
	if f.present {
		return "/usr/local/bin/fake-agent", true
	}
	return "", false
}
func (f fakeAdapter) CLIInstallCommand() string { return f.install }

func TestGuardMissingCLI(t *testing.T) {
	dir := t.TempDir()
	if got := GuardMissingCLI(dir, fakeAdapter{present: true, install: "x"}, "fake-agent"); got != "fake-agent" {
		t.Fatalf("present CLI should not be wrapped: %q", got)
	}
	if got := GuardMissingCLI(dir, fakeAdapter{}, "fake-agent"); got != "fake-agent" {
		t.Fatalf("no installer should not be wrapped: %q", got)
	}
	got := GuardMissingCLI(dir, fakeAdapter{install: "npm i -g fake"}, "fake-agent --x")
	if !strings.HasPrefix(got, "sh ") || !strings.HasSuffix(got, " && fake-agent --x") {
		t.Fatalf("unexpected wrap: %q", got)
	}
	if !strings.Contains(got, "'Fake Agent isn'\"'\"'t installed.'") || !strings.Contains(got, "'npm i -g fake'") {
		t.Fatalf("args not quoted: %q", got)
	}
}
