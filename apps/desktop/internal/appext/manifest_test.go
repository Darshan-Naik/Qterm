package appext

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestParseManifestValid(t *testing.T) {
	raw := `{
		"manifestVersion": 1,
		"id": "hello-world",
		"name": "Hello",
		"version": "1.0.0",
		"description": "A tiny extension.",
		"author": "Qterm",
		"capabilities": ["workspace:read"],
		"contributes": {
			"titleBar": [
				{ "id": "chip", "title": "Hello", "entry": "popover.html", "width": 200, "height": 100 }
			]
		}
	}`
	var parsed any
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		t.Fatalf("json: %v", err)
	}
	m, err := ParseManifest(parsed)
	if err != nil {
		t.Fatalf("ParseManifest: %v", err)
	}
	if m.ID != "hello-world" || m.Name != "Hello" || m.Version != "1.0.0" {
		t.Fatalf("unexpected manifest: %+v", m)
	}
	if len(m.Capabilities) != 1 || m.Capabilities[0] != "workspace:read" {
		t.Fatalf("capabilities: %v", m.Capabilities)
	}
	if len(m.Contributes.TitleBar) != 1 || m.Contributes.TitleBar[0].Entry != "popover.html" {
		t.Fatalf("titleBar: %+v", m.Contributes.TitleBar)
	}
}

func TestActivityArtKeepsItsNameAndTint(t *testing.T) {
	parse := func(orbs string) (*OrbsContribute, error) {
		var raw any
		if err := json.Unmarshal([]byte(orbs), &raw); err != nil {
			t.Fatal(err)
		}
		return parseOrbs(raw)
	}
	got, err := parse(`{"label":"Bits","tint":true,"states":{"waiting":"a/w.svg"}}`)
	if err != nil || got.Label != "Bits" || !got.Tint || got.States["waiting"] != "a/w.svg" {
		t.Fatalf("%+v %v", got, err)
	}
	// Written before there was a name or a tint.
	if got, err := parse(`{"states":{"idle":"i.svg"}}`); err != nil || got.Label != "" || got.Tint {
		t.Fatalf("%+v %v", got, err)
	}
	for _, bad := range []string{`{"tint":"red","states":{"idle":"i.svg"}}`, `{"states":{"idle":"../../i.svg"}}`} {
		if _, err := parse(bad); err == nil {
			t.Errorf("took %s", bad)
		}
	}
}

func TestParseManifestRejectsBadIdMessage(t *testing.T) {
	raw := map[string]any{
		"manifestVersion": float64(1),
		"id":              "Not-Valid",
		"name":            "Bad",
		"version":         "1.0.0",
		"capabilities":    []any{},
		"contributes":     map[string]any{},
	}
	_, err := ParseManifest(raw)
	if err == nil {
		t.Fatal("expected error for bad id")
	}
	if !strings.Contains(strings.ToLower(err.Error()), "id") {
		t.Fatalf("error should mention id: %v", err)
	}
}

func TestMistakesOldInstallsMayHaveOnlyWarn(t *testing.T) {
	m, err := ParseManifest(map[string]any{
		"manifestVersion": 1.0, "id": "loose", "name": "Loose", "version": "1",
		"main": "main.mjs", "capabilities": []any{"agent:tools"},
		"contributes": map[string]any{
			"titleBar": []any{map[string]any{"id": "same", "title": "T", "entry": "t.html"}},
			"sidebar":  []any{map[string]any{"id": "same", "title": "S", "entry": "s.html"}},
			"commands": []any{map[string]any{"id": "c", "title": "C", "open": "nowhere"}, map[string]any{"id": "w", "title": "W", "open": "window:hud"}},
			"settings": []any{
				map[string]any{"key": "n", "title": "N", "type": "number", "default": "five"},
				map[string]any{"key": "s", "title": "S", "type": "select", "default": "a", "options": []any{map[string]any{"value": "a", "label": "A"}}},
			},
			"tools":  []any{map[string]any{"name": "bare", "description": "d", "inputSchema": map[string]any{}}, map[string]any{"name": "list", "description": "d", "inputSchema": map[string]any{"type": "array"}}},
			"styles": []any{"all.css", map[string]any{"file": "app.css", "windows": []any{"app"}}},
			"themes": []any{map[string]any{"id": "a", "label": "A", "base": "vscode"}, map[string]any{"id": "b", "label": "B", "base": "high-contrast-dark"}},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(m.Warnings) != 4 {
		t.Fatalf("warnings %q", m.Warnings)
	}
	c := m.Contributes
	if c.Commands[0].Open != "" || c.Commands[1].Open != "window:hud" {
		t.Fatalf("commands %+v", c.Commands)
	}
	if c.Settings[0].Default != nil || c.Settings[1].Default != "a" {
		t.Fatalf("settings %+v", c.Settings)
	}
	if c.Tools[0].InputSchema["type"] != "object" || c.Tools[1].InputSchema != nil {
		t.Fatalf("tools %+v", c.Tools)
	}
	if len(c.Styles) != 2 || c.Styles[0].File != "all.css" || c.Styles[0].Windows != nil {
		t.Fatalf("styles %+v", c.Styles)
	}
	if c.Themes[0].Base != "modern-dark" || c.Themes[1].Base != "high-contrast" {
		t.Fatalf("themes %+v", c.Themes)
	}
}

func TestIconThemes(t *testing.T) {
	parse := func(paired string) (Manifest, error) {
		return ParseManifest(map[string]any{
			"manifestVersion": 1.0, "id": "icons", "name": "Icons", "version": "1",
			"contributes": map[string]any{
				"themes":     []any{map[string]any{"id": "t", "label": "T", "iconTheme": paired}},
				"iconThemes": []any{map[string]any{"id": "set", "label": "Set", "path": "set.json", "icons": "icons.json"}},
			},
		})
	}
	m, err := parse("set")
	if err != nil || len(m.Contributes.IconThemes) != 1 || m.Contributes.Themes[0].IconTheme != "set" {
		t.Fatalf("%+v %v", m.Contributes, err)
	}
	if missing := MissingFiles(t.TempDir(), m); len(missing) != 2 {
		t.Fatalf("missing %v", missing)
	}
	if _, err := parse("other"); err == nil {
		t.Fatal("took a pairing with an icon theme it doesn't have")
	}
}
