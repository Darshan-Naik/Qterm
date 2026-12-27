package appext

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// A theme's fonts, radius, stylesheet and editor colours. Every value here
// ends up in a CSS declaration or a file read from disk, so each is held to
// a narrow shape: font stacks are names and quotes only, lengths are plain
// numbers with a unit, and files stay inside the extension's folder.

const (
	MaxFontStack       = 300
	MaxFontFaces       = 16
	MaxEditorThemeSize = 512 * 1024
	MaxTokenRules      = 2000
	maxScopesPerRule   = 100
	maxScopeLength     = 200
)

var (
	fontStackPattern  = regexp.MustCompile(`^[\p{L}\p{N} ,'"._+-]+$`)
	fontFamilyPattern = regexp.MustCompile(`^[\p{L}\p{N} ._+-]{1,64}$`)
	fontWeightPattern = regexp.MustCompile(`^(normal|bold|[1-9]00)( [1-9]00)?$`)
	fontFilePattern   = regexp.MustCompile(`(?i)\.(woff2?|ttf|otf)$`)
	radiusPattern     = regexp.MustCompile(`^(0|(\d{1,3}(\.\d{1,3})?)(px|rem|em))$`)
	hexColorPattern   = regexp.MustCompile(`^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$`)
	fontStylePattern  = regexp.MustCompile(`^[a-z ]{0,40}$`)
	// Only what the code editor draws; a whole workbench theme is hundreds
	// of keys it never reads.
	editorColorKey = regexp.MustCompile(`^(editor|editorGutter|editorLineNumber|editorCursor|editorWidget|editorIndentGuide|editorBracketMatch|editorWhitespace|diffEditor|scrollbarSlider|minimap)\.`)
)

// Largest radius per unit: past these, buttons turn into pills.
var maxRadius = map[string]float64{"px": 48, "rem": 3, "em": 3}

// CleanFontStack checks a CSS font stack like `"Dusk Sans", system-ui, sans-serif`.
func CleanFontStack(value, where string) (string, error) {
	s := strings.TrimSpace(value)
	if s == "" {
		return "", fail("%s must be a font stack.", where)
	}
	if len(s) > MaxFontStack {
		return "", fail("%s is over %d characters.", where, MaxFontStack)
	}
	if !fontStackPattern.MatchString(s) || strings.Count(s, `"`)%2 != 0 || strings.Count(s, "'")%2 != 0 {
		return "", fail("%s %q must be font names, quoted where they have spaces, separated by commas.", where, s)
	}
	return s, nil
}

// CleanRadius checks a corner radius like "0.5rem" or "6px".
func CleanRadius(value, where string) (string, error) {
	s := strings.TrimSpace(value)
	m := radiusPattern.FindStringSubmatch(s)
	if m == nil {
		return "", fail("%s must be a length like \"0.5rem\" or \"6px\".", where)
	}
	if s != "0" {
		n, _ := strconv.ParseFloat(m[2], 64)
		if n > maxRadius[m[4]] {
			return "", fail("%s may be at most %g%s.", where, maxRadius[m[4]], m[4])
		}
	}
	return s, nil
}

// cleanTypedFile is CleanFile plus the file kind the field takes.
func cleanTypedFile(value any, where string, kind *regexp.Regexp, kinds string) (string, error) {
	s, ok := value.(string)
	if !ok {
		return "", fail("%s must be a file path.", where)
	}
	path, err := CleanFile(s, where)
	if err != nil {
		return "", err
	}
	if !kind.MatchString(path) {
		return "", fail("%s %q must be a %s file.", where, path, kinds)
	}
	return path, nil
}

var (
	cssFile  = regexp.MustCompile(`(?i)\.css$`)
	jsonFile = regexp.MustCompile(`(?i)\.json$`)
)

func parseFontFaces(value any, where string) ([]FontFace, error) {
	if value == nil {
		return nil, nil
	}
	arr, ok := value.([]any)
	if !ok {
		return nil, fail("%s must be a list.", where)
	}
	if len(arr) > MaxFontFaces {
		return nil, fail("%s holds more than %d entries.", where, MaxFontFaces)
	}
	out := make([]FontFace, 0, len(arr))
	for i, v := range arr {
		at := fmt.Sprintf("%s[%d]", where, i)
		item, ok := v.(map[string]any)
		if !ok {
			return nil, fail("%s must be an object.", at)
		}
		family, err := textField(item, "family", at, 64)
		if err != nil {
			return nil, err
		}
		if !fontFamilyPattern.MatchString(family) {
			return nil, fail("%s.family %q may only hold letters, digits, spaces, dots and dashes.", at, family)
		}
		file, err := cleanTypedFile(item["file"], at+".file", fontFilePattern, ".woff2, .woff, .ttf or .otf")
		if err != nil {
			return nil, err
		}
		weight, err := optTextField(item, "weight", at, 20)
		if err != nil {
			return nil, err
		}
		if weight != "" && !fontWeightPattern.MatchString(weight) {
			return nil, fail("%s.weight must be like \"400\", \"100 900\" or \"bold\".", at)
		}
		style, err := optTextField(item, "style", at, 10)
		if err != nil {
			return nil, err
		}
		if style != "" && style != "normal" && style != "italic" && style != "oblique" {
			return nil, fail("%s.style must be \"normal\", \"italic\" or \"oblique\".", at)
		}
		out = append(out, FontFace{Family: family, File: file, Weight: weight, Style: style})
	}
	return out, nil
}

// parseFonts reads `{ sans?, mono?, terminal?, faces? }`. Nil when empty.
func parseFonts(value any, where string) (*Fonts, error) {
	if value == nil {
		return nil, nil
	}
	raw, ok := value.(map[string]any)
	if !ok {
		return nil, fail("%s must be an object.", where)
	}
	out := &Fonts{}
	for key, v := range raw {
		at := where + "." + key
		if key == "faces" {
			faces, err := parseFontFaces(v, at)
			if err != nil {
				return nil, err
			}
			out.Faces = faces
			continue
		}
		s, ok := v.(string)
		if !ok {
			if v == nil {
				continue
			}
			return nil, fail("%s must be a font stack.", at)
		}
		stack, err := CleanFontStack(s, at)
		if err != nil {
			return nil, err
		}
		switch key {
		case "sans":
			out.Sans = stack
		case "mono":
			out.Mono = stack
		case "terminal":
			out.Terminal = stack
		default:
			return nil, fail("%s may hold %s and faces.", where, strings.Join(ThemeFontKeys, ", "))
		}
	}
	if out.Sans == "" && out.Mono == "" && out.Terminal == "" && len(out.Faces) == 0 {
		return nil, nil
	}
	return out, nil
}

// parseThemeExtras reads a theme's optional fonts, radius, style and editor.
func parseThemeExtras(item map[string]any, where string, theme *Theme) error {
	fonts, err := parseFonts(item["fonts"], where+".fonts")
	if err != nil {
		return err
	}
	theme.Fonts = fonts
	if r, ok := item["radius"]; ok && r != nil {
		s, ok := r.(string)
		if !ok {
			return fail("%s.radius must be a length like \"0.5rem\" or \"6px\".", where)
		}
		if theme.Radius, err = CleanRadius(s, where+".radius"); err != nil {
			return err
		}
	}
	if v := item["style"]; v != nil {
		if theme.Style, err = cleanTypedFile(v, where+".style", cssFile, ".css"); err != nil {
			return err
		}
	}
	if v := item["editor"]; v != nil {
		if theme.Editor, err = cleanTypedFile(v, where+".editor", jsonFile, ".json"); err != nil {
			return err
		}
	}
	if item["iconTheme"] != nil {
		if theme.IconTheme, err = partField(item, "iconTheme", where); err != nil {
			return err
		}
	}
	return nil
}

// ResolveInside is root/rel with symlinks followed, refused if that leaves
// root. A file that isn't there is os.ErrNotExist.
func ResolveInside(root, rel string) (string, error) {
	base, err := filepath.EvalSymlinks(root)
	if err != nil {
		return "", err
	}
	target, err := filepath.EvalSymlinks(filepath.Join(root, filepath.FromSlash(rel)))
	if err != nil {
		return "", err
	}
	if target != base && !strings.HasPrefix(target, base+string(os.PathSeparator)) {
		return "", errOutside
	}
	return target, nil
}

var errOutside = errors.New("outside the extension's folder")

// themeFiles lists the files themes and fonts name, with where each is named.
func themeFiles(c Contributes) [][2]string {
	var out [][2]string
	faces := func(f *Fonts, where string) {
		if f == nil {
			return
		}
		for i, face := range f.Faces {
			out = append(out, [2]string{face.File, fmt.Sprintf("%s.faces[%d].file", where, i)})
		}
	}
	for i, t := range c.Themes {
		where := fmt.Sprintf("contributes.themes[%d]", i)
		if t.Style != "" {
			out = append(out, [2]string{t.Style, where + ".style"})
		}
		if t.Editor != "" {
			out = append(out, [2]string{t.Editor, where + ".editor"})
		}
		faces(t.Fonts, where+".fonts")
	}
	for i, t := range c.IconThemes {
		where := fmt.Sprintf("contributes.iconThemes[%d]", i)
		out = append(out, [2]string{t.Path, where + ".path"})
		if t.Icons != "" {
			out = append(out, [2]string{t.Icons, where + ".icons"})
		}
	}
	faces(c.Fonts, "contributes.fonts")
	return out
}

// loadThemeAssets refuses theme files that a symlink takes out of dir and
// reads each theme's editor colours. A file that isn't there is left to
// MissingFiles, except an editor theme, which the theme can't do without.
func loadThemeAssets(dir string, m *Manifest) error {
	for _, f := range themeFiles(m.Contributes) {
		if _, err := ResolveInside(dir, f[0]); errors.Is(err, errOutside) {
			return fail("%s %q must stay inside the extension's folder.", f[1], f[0])
		}
	}
	for i := range m.Contributes.Themes {
		t := &m.Contributes.Themes[i]
		if t.Editor == "" {
			continue
		}
		editor, err := ReadEditorTheme(dir, t.Editor, fmt.Sprintf("contributes.themes[%d].editor", i))
		if err != nil {
			return err
		}
		t.EditorTheme = editor
	}
	return nil
}

// ReadEditorTheme reads a VS Code colour theme file, keeping only what the
// editor and code highlighting use.
func ReadEditorTheme(dir, rel, where string) (*EditorTheme, error) {
	path, err := ResolveInside(dir, rel)
	if errors.Is(err, errOutside) {
		return nil, fail("%s %q must stay inside the extension's folder.", where, rel)
	}
	if err != nil {
		return nil, fail("%s %q is missing.", where, rel)
	}
	st, err := os.Stat(path)
	if err != nil || !st.Mode().IsRegular() {
		return nil, fail("%s %q is missing.", where, rel)
	}
	if st.Size() > MaxEditorThemeSize {
		return nil, fail("%s %q is over %d KB.", where, rel, MaxEditorThemeSize/1024)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, fail("%s %q can't be read.", where, rel)
	}
	var parsed any
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return nil, fail("%s %q is not valid JSON.", where, rel)
	}
	theme, err := ParseEditorTheme(parsed)
	if err != nil {
		return nil, fail("%s %q %s", where, rel, err.Error())
	}
	return theme, nil
}

// ParseEditorTheme reads a decoded VS Code colour theme.
func ParseEditorTheme(value any) (*EditorTheme, error) {
	obj, ok := value.(map[string]any)
	if !ok {
		return nil, errors.New("must hold a JSON object.")
	}
	out := &EditorTheme{Colors: map[string]string{}, TokenColors: []TokenColor{}}
	if colors, ok := obj["colors"].(map[string]any); ok {
		for key, v := range colors {
			if s, ok := v.(string); ok && editorColorKey.MatchString(key) && hexColorPattern.MatchString(s) {
				out.Colors[key] = s
			}
		}
	}
	// `settings` is the older tmTheme name for the same list.
	rules, ok := obj["tokenColors"].([]any)
	if !ok {
		rules, _ = obj["settings"].([]any)
	}
	if len(rules) > MaxTokenRules {
		rules = rules[:MaxTokenRules]
	}
	for _, r := range rules {
		rule, ok := r.(map[string]any)
		if !ok {
			continue
		}
		settings, ok := rule["settings"].(map[string]any)
		if !ok {
			continue
		}
		var s TokenSettings
		if fg, ok := settings["foreground"].(string); ok && hexColorPattern.MatchString(fg) {
			s.Foreground = fg
		}
		fontStyle, hasStyle := settings["fontStyle"].(string)
		if hasStyle && fontStylePattern.MatchString(fontStyle) {
			s.FontStyle = fontStyle
		} else {
			hasStyle = false
		}
		if s.Foreground == "" && !hasStyle {
			continue
		}
		scopes := parseScopes(rule["scope"])
		// A rule whose scopes were all unusable would become the default.
		if rule["scope"] != nil && len(scopes) == 0 {
			continue
		}
		out.TokenColors = append(out.TokenColors, TokenColor{Scope: scopes, Settings: s})
	}
	if len(out.TokenColors) == 0 {
		return nil, errors.New("has no tokenColors.")
	}
	return out, nil
}

// parseScopes takes "a, b" or ["a", "b"] to ["a", "b"].
func parseScopes(value any) []string {
	var parts []string
	switch v := value.(type) {
	case string:
		parts = strings.Split(v, ",")
	case []any:
		for _, item := range v {
			if s, ok := item.(string); ok {
				parts = append(parts, strings.Split(s, ",")...)
			}
		}
	}
	var out []string
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" || len(p) > maxScopeLength {
			continue
		}
		out = append(out, p)
		if len(out) == maxScopesPerRule {
			break
		}
	}
	return out
}

// WithoutEditorThemes is c with each theme's editor colours left out, for
// replies where the file name says enough.
func (c Contributes) WithoutEditorThemes() Contributes {
	if len(c.Themes) == 0 {
		return c
	}
	themes := make([]Theme, len(c.Themes))
	for i, t := range c.Themes {
		t.EditorTheme = nil
		themes[i] = t
	}
	c.Themes = themes
	return c
}
