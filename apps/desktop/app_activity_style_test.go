package main

import (
	"testing"

	"qterm/internal/appext"
	"qterm/internal/config"
)

func TestActivityLookDrawsOnlyThePickedExtension(t *testing.T) {
	assets := appext.AssetInfo{BaseURL: "http://127.0.0.1:9", Token: "tok"}
	pixel := appext.Info{ID: "pixel", Enabled: true, Rev: 3, Contributes: appext.Contributes{
		Orbs: &appext.OrbsContribute{Tint: true, States: map[string]string{"waiting": "orbs/on hold.svg"}},
	}}
	off, held := pixel, pixel
	off.Enabled, held.Paused = false, true

	if look := activityLook("extension:pixel", []appext.Info{pixel}, assets); !look.Tint || look.Images["waiting"] != "http://127.0.0.1:9/t/tok/ext/pixel/orbs/on%20hold.svg?v=3" {
		t.Fatalf("images %v", look.Images)
	}
	for name, c := range map[string]struct {
		style string
		ext   appext.Info
	}{
		"installed, not picked": {config.ActivityOrbs, pixel},
		"picked, switched off":  {"extension:pixel", off},
		"picked, all held off":  {"extension:pixel", held},
		"picked, gone":          {"extension:other", pixel},
	} {
		if look := activityLook(c.style, []appext.Info{c.ext}, assets); look.Images != nil || look.Tint || look.Style != c.style {
			t.Errorf("%s: %+v", name, look)
		}
	}
}

func TestNormalizeActivityStyle(t *testing.T) {
	for in, want := range map[string]string{
		"": "orbs", "orbs": "orbs", "loaders": "loaders", "rings": "orbs", "extension:": "orbs", "extension:pixel": "extension:pixel",
	} {
		if got := config.NormalizeActivityStyle(in); got != want {
			t.Errorf("%q: %q", in, got)
		}
	}
}
