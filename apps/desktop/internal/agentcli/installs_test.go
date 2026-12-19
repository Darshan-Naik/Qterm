package agentcli

import "testing"

func TestCLIInstallsSkipsPlainShell(t *testing.T) {
	list := CLIInstalls(true)
	if len(list) == 0 {
		t.Fatal("expected installable agents")
	}
	for _, it := range list {
		if it.AdapterID == "plain" {
			t.Fatal("plain shell must never be offered as an agent install")
		}
		if it.Command == "" {
			t.Fatalf("%s has no install command", it.AdapterID)
		}
	}
	// Cached answer matches.
	if again := CLIInstalls(false); len(again) != len(list) {
		t.Fatalf("cache changed length: %d vs %d", len(again), len(list))
	}
}
