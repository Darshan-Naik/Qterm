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

func TestThemeMenuListsAndMarksExtensionThemes(t *testing.T) {
	a := &App{}
	ext := []MenuThemeChoice{{Key: "pack:night", Label: "Night"}}
	a.SyncMenuThemes("pack:night", ext)
	menu := a.buildAppMenu()

	night := menu.FindByLabel("Night")
	if night == nil {
		t.Fatal("expected the extension theme in View > Theme")
	}
	if !night.Checked() || a.themeMenuItems["system"].Checked() {
		t.Fatal("expected the extension theme marked, not the built-in one")
	}

	// Saving the built-in mode under an extension theme keeps its mark.
	a.syncMenuTheme("dark")
	if !night.Checked() || a.themeMenuItems["dark"].Checked() {
		t.Fatal("expected the extension theme to stay marked while it is on")
	}

	a.SyncMenuThemes("dark", ext)
	if night.Checked() || !a.themeMenuItems["dark"].Checked() {
		t.Fatal("expected Dark marked once the extension theme is off")
	}
}
