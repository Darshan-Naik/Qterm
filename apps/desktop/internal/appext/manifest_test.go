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

// The guide's starter must stay a manifest this app accepts.
func TestGuideStarterParses(t *testing.T) {
	start := strings.Index(Guide, "`qterm-extension.json`:\n\n```json\n")
	if start < 0 {
		t.Fatal("guide has no starter manifest")
	}
	body := Guide[start+len("`qterm-extension.json`:\n\n```json\n"):]
	body = body[:strings.Index(body, "```")]
	var raw any
	if err := json.Unmarshal([]byte(body), &raw); err != nil {
		t.Fatal(err)
	}
	if _, err := ParseManifest(raw); err != nil {
		t.Fatal(err)
	}
}
