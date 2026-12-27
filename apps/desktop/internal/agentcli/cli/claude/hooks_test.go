package claude

import (
	"path/filepath"
	"testing"

	"qterm/internal/agentcli/core"
)

func setCLIVersion(t *testing.T, version string) {
	t.Helper()
	was := readCLIVersion
	readCLIVersion = func() string { return version }
	t.Cleanup(func() { readCLIVersion = was })
}

func TestNewerHooksWaitForACLIThatKnowsThem(t *testing.T) {
	for version, want := range map[string]bool{"": false, "2.1.334": false, "2.1.335": true, "2.2.0": true} {
		setCLIVersion(t, version)
		hooks := pluginHooks()
		for _, event := range newerHookEvents {
			if _, ok := hooks[event]; ok != want {
				t.Errorf("%q: %s present = %v", version, event, ok)
			}
		}
		for _, event := range hookEvents {
			if _, ok := hooks[event]; !ok {
				t.Errorf("%q: %s is missing", version, event)
			}
		}
	}
}

func TestHooksAreAddedOnceTheCLIIsUpdated(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	write := func(version string) {
		setCLIVersion(t, version)
		if err := core.WriteConfigJSON(filepath.Join(pluginRoot(), "hooks", "hooks.json"), map[string]any{"hooks": pluginHooks()}); err != nil {
			t.Fatal(err)
		}
	}
	a := adapter{}
	write("2.1.300")
	if a.ReportsStops() || a.HooksOutdated() {
		t.Error("an old CLI has all it can take")
	}
	setCLIVersion(t, claudeWanted)
	if !a.HooksOutdated() {
		t.Error("the updated CLI knows more than it was connected with")
	}
	write(claudeWanted)
	if !a.ReportsStops() || a.HooksOutdated() {
		t.Error("connected again, it has everything")
	}
}
