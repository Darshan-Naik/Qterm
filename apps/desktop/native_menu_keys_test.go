//go:build !engine

package main

import (
	"path/filepath"
	"testing"

	"qterm/internal/config"
)

func TestAccelerator(t *testing.T) {
	tests := []struct {
		name string
		in   config.KeyChord
		want string
	}{
		{"letter", config.KeyChord{Key: "k", MetaOrCtrl: true}, "CmdOrCtrl+k"},
		{"by code where Option changes the character", config.KeyChord{Key: "Ω", Codes: []string{"KeyZ"}, MetaOrCtrl: true, Alt: true}, "CmdOrCtrl+Option+z"},
		{"first known code", config.KeyChord{Key: "=", Codes: []string{"NumpadAdd", "Equal"}, MetaOrCtrl: true}, "CmdOrCtrl+="},
		{"named key", config.KeyChord{Key: "ArrowUp", CtrlOnly: true, Shift: true}, "Ctrl+Shift+up"},
		{"no modifier", config.KeyChord{Key: "k"}, ""},
		{"a key a menu can't show", config.KeyChord{Key: "MediaPlay", MetaOrCtrl: true}, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := accelerator(tt.in); got != tt.want {
				t.Fatalf("got %q, want %q", got, tt.want)
			}
		})
	}
}

func TestMenuFollowsRebinding(t *testing.T) {
	a := &App{store: config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))}
	if got := a.menuAccelerator("toggleZenMode", "CmdOrCtrl+Option+z"); got != "CmdOrCtrl+Option+z" {
		t.Fatalf("default = %q", got)
	}
	if err := a.SaveKeybindings(config.KeybindingOverrides{"toggleZenMode": {{Key: "j", CtrlOnly: true}}}); err != nil {
		t.Fatal(err)
	}
	if got := a.menuAccelerator("toggleZenMode", "CmdOrCtrl+Option+z"); got != "Ctrl+j" {
		t.Fatalf("rebound = %q", got)
	}
}
