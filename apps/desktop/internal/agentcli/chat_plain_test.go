package agentcli

import (
	"testing"

	"qterm/internal/agentcli/core"
)

func TestPlainRegistered(t *testing.T) {
	a, ok := Find("plain")
	if !ok {
		t.Fatal("plain adapter missing")
	}
	if a.Name() != "Plain Terminal" {
		t.Fatalf("name=%s", a.Name())
	}
	if !a.Installed() {
		t.Fatal("plain should be installed")
	}
	if SkipPluginVersion(a) != true {
		t.Fatal("plain should skip plugin versioning")
	}
	if _, ok := core.AsChatter(a); ok {
		t.Fatal("plain should not expose chat")
	}
	cmd, err := LaunchCommand("plain", core.LaunchOptions{})
	if err != nil || cmd == "" {
		t.Fatalf("launch: %q %v", cmd, err)
	}
}

func TestAgyChatProvider(t *testing.T) {
	p, ok := ChatFor("agy")
	if !ok || p == nil {
		t.Fatal("agy should expose ACP chat")
	}
	info := ListCLIs("")
	var found bool
	for _, c := range info {
		if c.ID == "agy" && c.Features.Chat {
			found = true
		}
	}
	if !found {
		t.Fatal("agy features.chat missing from ListCLIs")
	}
}
