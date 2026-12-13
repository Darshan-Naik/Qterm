package main

import (
	"testing"

	"qterm/internal/appmode"
)

func TestBuildAppMenuMatchesStructureAndThemeSync(t *testing.T) {
	a := &App{}
	menu := a.buildAppMenu()

	required := []string{
		"About " + appmode.AppTitle,
		"Check for Updates",
		"Settings",
		"Add Project",
		"Session History",
		"New Automation",
		"New Bot",
		"Quit " + appmode.AppTitle,
		"Reload",
		"Force Reload",
		"Toggle Inspector",
		"Zoom In",
		"Zoom Out",
		"Actual Size",
		"Usage",
		"Theme",
		"System",
		"Dark",
		"Modern Dark",
		"Light",
		"Toggle Zen Mode",
	}
	for _, label := range required {
		if item := menu.FindByLabel(label); item == nil {
			t.Errorf("menu missing required item %q", label)
		}
	}

	for _, removed := range []string{"File", "Window", "Developer"} {
		if item := menu.FindByLabel(removed); item != nil {
			t.Errorf("menu should not include top-level %q submenu", removed)
		}
	}

	if !a.themeMenuItems["system"].Checked() {
		t.Fatal("expected System theme radio item to be checked by default")
	}
	a.syncMenuTheme("modern-dark")
	if !a.themeMenuItems["modern-dark"].Checked() {
		t.Fatal("expected Modern Dark theme radio item to be checked after syncMenuTheme")
	}
	if a.themeMenuItems["system"].Checked() {
		t.Fatal("expected System theme radio item to uncheck when Modern Dark is selected")
	}

	bindings := a.mainWindowKeyBindings()
	for _, accel := range []string{"CmdOrCtrl+f", "CmdOrCtrl+Shift+=", "CmdOrCtrl+Plus"} {
		if _, ok := bindings[accel]; !ok {
			t.Errorf("mainWindowKeyBindings missing %q", accel)
		}
	}
}
