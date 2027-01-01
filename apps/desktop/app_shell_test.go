package main

import (
	"os/exec"
	"strings"
	"testing"
)

// The engine is everything but the screen. Were it to come to need the window
// toolkit again, it could no longer run on a server or behind a browser.
func TestTheEngineKnowsNoWindows(t *testing.T) {
	out, err := exec.Command("go", "list", "-deps", "-tags", "engine", ".").Output()
	if err != nil {
		t.Skip("no go to ask")
	}
	for dep := range strings.Lines(string(out)) {
		if strings.Contains(dep, "wailsapp") {
			t.Errorf("the engine depends on %s", strings.TrimSpace(dep))
		}
	}
}
