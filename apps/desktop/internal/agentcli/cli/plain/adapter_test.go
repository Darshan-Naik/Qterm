package plain

import (
	"strings"
	"testing"

	"qterm/internal/agentcli/core"
)

func TestPlainAdapterBasics(t *testing.T) {
	a := New()
	if a.ID() != "plain" {
		t.Fatalf("id=%s", a.ID())
	}
	if a.Name() != "Plain Terminal" {
		t.Fatalf("name=%s", a.Name())
	}
	if !a.Installed() {
		t.Fatal("expected always installed")
	}
	if f, ok := a.(core.Featured); !ok || f.Features().Chat {
		t.Fatal("plain should not advertise chat")
	}
	res, err := a.Install(core.InstallCtx{})
	if err != nil || !res.Installed {
		t.Fatalf("install: %+v %v", res, err)
	}
	l, ok := a.(core.Launcher)
	if !ok {
		t.Fatal("expected launcher")
	}
	cmd, err := l.LaunchCommand(core.LaunchOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(cmd, "plain shell") {
		t.Fatalf("cmd=%q", cmd)
	}
}
