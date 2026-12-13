package appext

import "testing"

func TestAgentToolNameRoundTrip(t *testing.T) {
	name := AgentToolName("script-runner", "run_script")
	if name != "ext_script_runner__run_script" {
		t.Fatalf("name %q", name)
	}
	extID, tool, ok := ParseAgentToolName(name)
	if !ok || extID != "script-runner" || tool != "run_script" {
		t.Fatalf("parse %q %q %v", extID, tool, ok)
	}
}

func TestParseManifestChatThemes(t *testing.T) {
	raw := map[string]any{
		"manifestVersion": float64(1),
		"id":              "theme-pack",
		"name":            "Themes",
		"version":         "1.0.0",
		"capabilities":    []any{},
		"contributes": map[string]any{
			"themes": []any{
				map[string]any{
					"id": "ocean", "label": "Ocean", "base": "dark",
					"colors": map[string]any{"background": "#001"},
				},
			},
			"dialogs": []any{
				map[string]any{"id": "about", "title": "About", "entry": "about.html"},
			},
			"chat": map[string]any{
				"blocks": []any{
					map[string]any{"language": "mermaid", "entry": "mermaid.html", "height": float64(200)},
				},
				"composerActions": []any{
					map[string]any{"id": "snip", "title": "Snippet", "command": "snip"},
				},
			},
			"orbs": map[string]any{
				"states": map[string]any{"idle": "idle.svg", "working": "work.svg"},
			},
		},
	}
	m, err := ParseManifest(raw)
	if err != nil {
		t.Fatal(err)
	}
	if len(m.Contributes.Themes) != 1 || m.Contributes.Themes[0].ID != "ocean" {
		t.Fatalf("themes %+v", m.Contributes.Themes)
	}
	if len(m.Contributes.Dialogs) != 1 {
		t.Fatalf("dialogs %+v", m.Contributes.Dialogs)
	}
	if m.Contributes.Chat == nil || len(m.Contributes.Chat.Blocks) != 1 {
		t.Fatalf("chat %+v", m.Contributes.Chat)
	}
	if m.Contributes.Orbs == nil || m.Contributes.Orbs.States["idle"] != "idle.svg" {
		t.Fatalf("orbs %+v", m.Contributes.Orbs)
	}
}
