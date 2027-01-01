//go:build !engine

package appwin

import (
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func TestOverlayOptionsFixedSize(t *testing.T) {
	o := Overlay{Name: "x", Width: 72, Height: 40}.options()
	if !o.DisableResize || o.MinWidth != 72 || o.MaxWidth != 72 || o.MinHeight != 40 || o.MaxHeight != 40 {
		t.Fatalf("a panel without a minimum keeps its size: %+v", o)
	}
	if !o.Hidden || !o.Frameless || !o.AlwaysOnTop {
		t.Fatal("a panel opens hidden, borderless and on top")
	}
	if o.Mac.WindowLevel != application.MacWindowLevelFloating {
		t.Fatalf("level = %q", o.Mac.WindowLevel)
	}
	if !o.Mac.PanelPreferences.NonActivating {
		t.Fatal("a panel must not bring the app forward")
	}
	if o.HideOnFocusLost || o.HideOnEscape {
		t.Fatal("only a dismissable panel hides itself")
	}
}

func TestOverlayOptionsResizable(t *testing.T) {
	o := Overlay{Name: "x", Width: 412, Height: 552, MinWidth: 352, MinHeight: 392, Dismissable: true}.options()
	if o.DisableResize || o.MaxWidth != 0 || o.MaxHeight != 0 {
		t.Fatal("a panel with a minimum can be resized")
	}
	if o.MinWidth != 352 || o.MinHeight != 392 {
		t.Fatalf("minimum = %dx%d", o.MinWidth, o.MinHeight)
	}
	if !o.HideOnFocusLost || !o.HideOnEscape {
		t.Fatal("a dismissable panel hides on blur and Escape")
	}
}

func TestOverlayOptionsLevel(t *testing.T) {
	o := Overlay{Name: "x", Width: 1, Height: 1, Level: application.MacWindowLevelPopUpMenu}.options()
	if o.Mac.WindowLevel != application.MacWindowLevelPopUpMenu {
		t.Fatalf("level = %q", o.Mac.WindowLevel)
	}
}
