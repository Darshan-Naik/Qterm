package appext

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func themeManifest(theme map[string]any, extra map[string]any) map[string]any {
	contributes := map[string]any{"themes": []any{theme}}
	for k, v := range extra {
		contributes[k] = v
	}
	return map[string]any{
		"manifestVersion": float64(1),
		"id":              "dusk",
		"name":            "Dusk",
		"version":         "1.0.0",
		"contributes":     contributes,
	}
}

func writeExtension(t *testing.T, manifest map[string]any, files map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	raw, err := json.Marshal(manifest)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, ManifestFileName), raw, 0o644); err != nil {
		t.Fatal(err)
	}
	for name, body := range files {
		path := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

const editorThemeJSON = `{
	"name": "Dusk",
	"colors": {
		"editor.background": "#15121f",
		"editor.foreground": "#e0def4",
		"activityBar.background": "#000000",
		"editorCursor.foreground": "red"
	},
	"tokenColors": [
		{ "settings": { "foreground": "#e0def4" } },
		{ "scope": "comment, punctuation.definition.comment", "settings": { "foreground": "#6e6a86", "fontStyle": "italic" } },
		{ "scope": ["keyword", "storage.type"], "settings": { "foreground": "#c4a7e7" } },
		{ "scope": "string", "settings": { "foreground": "url(x)" } },
		{ "scope": "", "settings": { "foreground": "#ffffff" } }
	]
}`

func TestThemeExtrasParse(t *testing.T) {
	m, err := ParseManifest(themeManifest(map[string]any{
		"id": "dusk", "label": "Dusk",
		"colors": map[string]any{"chat-user": "#222"},
		"fonts": map[string]any{
			"sans":     `"Dusk Sans", system-ui, sans-serif`,
			"terminal": "Menlo, monospace",
			"faces": []any{
				map[string]any{"family": "Dusk Sans", "file": "./fonts/dusk.woff2", "weight": "100 900"},
			},
		},
		"radius": "0.4rem",
		"style":  "dusk.css",
		"editor": "dusk-color-theme.json",
	}, map[string]any{"fonts": map[string]any{"mono": "Menlo, monospace"}}))
	if err != nil {
		t.Fatal(err)
	}
	th := m.Contributes.Themes[0]
	if th.Base != "dark" || th.Radius != "0.4rem" || th.Style != "dusk.css" || th.Editor != "dusk-color-theme.json" {
		t.Fatalf("theme: %+v", th)
	}
	if th.Fonts == nil || th.Fonts.Sans != `"Dusk Sans", system-ui, sans-serif` || th.Fonts.Terminal != "Menlo, monospace" {
		t.Fatalf("fonts: %+v", th.Fonts)
	}
	if len(th.Fonts.Faces) != 1 || th.Fonts.Faces[0].File != "fonts/dusk.woff2" {
		t.Fatalf("faces: %+v", th.Fonts.Faces)
	}
	if m.Contributes.Fonts == nil || m.Contributes.Fonts.Mono != "Menlo, monospace" {
		t.Fatalf("contributes.fonts: %+v", m.Contributes.Fonts)
	}
}

func TestThemeOnlyIDAndLabelRequired(t *testing.T) {
	m, err := ParseManifest(themeManifest(map[string]any{"id": "bare", "label": "Bare"}, nil))
	if err != nil {
		t.Fatal(err)
	}
	th := m.Contributes.Themes[0]
	if th.Fonts != nil || th.Radius != "" || th.Style != "" || th.Editor != "" || m.Contributes.Fonts != nil {
		t.Fatalf("expected no extras: %+v", th)
	}
}

func TestThemeExtrasRejected(t *testing.T) {
	cases := map[string]map[string]any{
		"style escapes":       {"style": "../outside.css"},
		"style absolute":      {"style": "/etc/theme.css"},
		"style not css":       {"style": "theme.js"},
		"editor escapes":      {"editor": "../../theme.json"},
		"editor not json":     {"editor": "theme.css"},
		"editor not string":   {"editor": 3.0},
		"radius bad unit":     {"radius": "4vw"},
		"radius injection":    {"radius": "4px; color: red"},
		"radius huge":         {"radius": "400px"},
		"radius not string":   {"radius": 4.0},
		"font injection":      {"fonts": map[string]any{"sans": "Inter; } body { display: none"}},
		"font url":            {"fonts": map[string]any{"sans": "url(https://x/y.woff)"}},
		"font open quote":     {"fonts": map[string]any{"mono": `"Menlo, monospace`}},
		"font too long":       {"fonts": map[string]any{"mono": strings.Repeat("a", MaxFontStack+1)}},
		"font unknown key":    {"fonts": map[string]any{"serif": "Georgia"}},
		"font not object":     {"fonts": "Inter"},
		"face escapes":        {"fonts": map[string]any{"faces": []any{map[string]any{"family": "X", "file": "../x.woff2"}}}},
		"face not a font":     {"fonts": map[string]any{"faces": []any{map[string]any{"family": "X", "file": "x.svg"}}}},
		"face family symbols": {"fonts": map[string]any{"faces": []any{map[string]any{"family": "X'}", "file": "x.woff2"}}}},
		"face bad weight":     {"fonts": map[string]any{"faces": []any{map[string]any{"family": "X", "file": "x.woff2", "weight": "heavy"}}}},
		"face bad style":      {"fonts": map[string]any{"faces": []any{map[string]any{"family": "X", "file": "x.woff2", "style": "slanted"}}}},
	}
	for name, extra := range cases {
		t.Run(name, func(t *testing.T) {
			theme := map[string]any{"id": "t", "label": "T"}
			for k, v := range extra {
				theme[k] = v
			}
			if _, err := ParseManifest(themeManifest(theme, nil)); err == nil {
				t.Fatalf("expected %s to be refused", name)
			}
		})
	}
	if _, err := ParseManifest(themeManifest(map[string]any{"id": "t", "label": "T"},
		map[string]any{"fonts": map[string]any{"terminal": "Menlo;"}})); err == nil {
		t.Fatal("expected contributes.fonts to be checked")
	}
}

func TestCleanRadius(t *testing.T) {
	for _, ok := range []string{"0", "6px", "0.5rem", "1.25em", "48px", "3rem"} {
		if _, err := CleanRadius(ok, "r"); err != nil {
			t.Errorf("%q: %v", ok, err)
		}
	}
	for _, bad := range []string{"", "-2px", "49px", "3.5rem", "1e3px", "calc(1px)", "6 px"} {
		if _, err := CleanRadius(bad, "r"); err == nil {
			t.Errorf("%q should be refused", bad)
		}
	}
}

func TestReadManifestLoadsEditorTheme(t *testing.T) {
	dir := writeExtension(t, themeManifest(map[string]any{
		"id": "dusk", "label": "Dusk", "editor": "dusk-color-theme.json",
	}, nil), map[string]string{"dusk-color-theme.json": editorThemeJSON})
	m, err := ReadManifest(dir)
	if err != nil {
		t.Fatal(err)
	}
	ed := m.Contributes.Themes[0].EditorTheme
	if ed == nil {
		t.Fatal("no editor theme")
	}
	// Workbench keys and non-hex colours are dropped.
	if len(ed.Colors) != 2 || ed.Colors["editor.background"] != "#15121f" {
		t.Fatalf("colors: %v", ed.Colors)
	}
	// The unscoped default stays; a rule with a bad colour and no style goes,
	// and so does one whose scope is empty.
	if len(ed.TokenColors) != 3 {
		t.Fatalf("tokenColors: %+v", ed.TokenColors)
	}
	if ed.TokenColors[0].Scope != nil {
		t.Fatalf("default rule got a scope: %+v", ed.TokenColors[0])
	}
	if got := ed.TokenColors[1]; len(got.Scope) != 2 || got.Scope[1] != "punctuation.definition.comment" || got.Settings.FontStyle != "italic" {
		t.Fatalf("comment rule: %+v", got)
	}
	// Agents asking to validate get the file name, not its contents.
	if m.Contributes.WithoutEditorThemes().Themes[0].EditorTheme != nil || m.Contributes.Themes[0].EditorTheme == nil {
		t.Fatal("WithoutEditorThemes must copy, not mutate")
	}
}

func TestReadManifestEditorThemeErrors(t *testing.T) {
	manifest := themeManifest(map[string]any{"id": "dusk", "label": "Dusk", "editor": "editor.json"}, nil)
	cases := map[string]string{
		"missing":   "",
		"not json":  "{ nope",
		"no tokens": `{ "colors": { "editor.background": "#000000" } }`,
		"array":     `[]`,
	}
	for name, body := range cases {
		t.Run(name, func(t *testing.T) {
			files := map[string]string{}
			if body != "" {
				files["editor.json"] = body
			}
			dir := writeExtension(t, manifest, files)
			if _, err := ReadManifest(dir); err == nil {
				t.Fatalf("expected an error")
			}
		})
	}
	t.Run("too big", func(t *testing.T) {
		dir := writeExtension(t, manifest, map[string]string{
			"editor.json": `{"tokenColors":[],"pad":"` + strings.Repeat("x", MaxEditorThemeSize) + `"}`,
		})
		if _, err := ReadManifest(dir); err == nil || !strings.Contains(err.Error(), "KB") {
			t.Fatalf("expected a size error, got %v", err)
		}
	})
}

func TestReadManifestRefusesSymlinkOut(t *testing.T) {
	outside := t.TempDir()
	if err := os.WriteFile(filepath.Join(outside, "secret.json"), []byte(editorThemeJSON), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(outside, "secret.css"), []byte("body{}"), 0o644); err != nil {
		t.Fatal(err)
	}
	for _, field := range []string{"editor", "style"} {
		t.Run(field, func(t *testing.T) {
			name := "linked.json"
			target := "secret.json"
			if field == "style" {
				name, target = "linked.css", "secret.css"
			}
			dir := writeExtension(t, themeManifest(map[string]any{"id": "t", "label": "T", field: name}, nil), nil)
			if err := os.Symlink(filepath.Join(outside, target), filepath.Join(dir, name)); err != nil {
				t.Skipf("symlink: %v", err)
			}
			_, err := ReadManifest(dir)
			if err == nil || !strings.Contains(err.Error(), "inside the extension's folder") {
				t.Fatalf("expected a refusal, got %v", err)
			}
		})
	}
	t.Run("font face", func(t *testing.T) {
		if err := os.WriteFile(filepath.Join(outside, "x.woff2"), []byte("w"), 0o644); err != nil {
			t.Fatal(err)
		}
		dir := writeExtension(t, themeManifest(map[string]any{"id": "t", "label": "T"}, map[string]any{
			"fonts": map[string]any{"faces": []any{map[string]any{"family": "X", "file": "x.woff2"}}},
		}), nil)
		if err := os.Symlink(filepath.Join(outside, "x.woff2"), filepath.Join(dir, "x.woff2")); err != nil {
			t.Skipf("symlink: %v", err)
		}
		if _, err := ReadManifest(dir); err == nil {
			t.Fatal("expected a refusal")
		}
	})
}

func TestValidateListsMissingThemeFiles(t *testing.T) {
	dir := writeExtension(t, themeManifest(map[string]any{
		"id": "t", "label": "T", "style": "theme.css",
		"fonts": map[string]any{"faces": []any{map[string]any{"family": "X", "file": "fonts/x.woff2"}}},
	}, nil), nil)
	_, err := Validate(dir)
	if err == nil || !strings.Contains(err.Error(), "theme.css") || !strings.Contains(err.Error(), "fonts/x.woff2") {
		t.Fatalf("expected both files listed, got %v", err)
	}
}
