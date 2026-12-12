package main

import (
	"testing"

	"qterm/internal/appmode"
)

func TestBuildAppMenuContainsRequiredAccelerators(t *testing.T) {
	a := &App{}
	menu := a.buildAppMenu()

	required := []string{
		"Settings…",
		"Quit " + appmode.AppTitle,
		"New Project…",
		"Zoom In",
		"Zoom Out",
		"Reset Zoom",
	}
	for _, label := range required {
		item := menu.FindByLabel(label)
		if item == nil {
			t.Errorf("menu missing required item %q", label)
		}
	}

	bindings := a.mainWindowKeyBindings()
	for _, accel := range []string{"CmdOrCtrl+Shift+=", "CmdOrCtrl+Plus"} {
		if _, ok := bindings[accel]; !ok {
			t.Errorf("mainWindowKeyBindings missing %q", accel)
		}
	}
}
