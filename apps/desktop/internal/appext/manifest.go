package appext

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

var (
	idPattern   = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{1,47}$`)
	partPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`)
	toolPattern = regexp.MustCompile(`^[a-z][a-z0-9_]{1,40}$`)
)

// ManifestError names a field so an author can fix the manifest from the message.
type ManifestError struct {
	Message string
}

func (e *ManifestError) Error() string { return e.Message }

func fail(format string, args ...any) error {
	return &ManifestError{Message: fmt.Sprintf(format, args...)}
}

func knownCapability(cap string) bool {
	for _, c := range Capabilities {
		if c == cap {
			return true
		}
	}
	return false
}

// CleanFile normalizes a relative path that must stay inside the extension folder.
func CleanFile(value, where string) (string, error) {
	if strings.TrimSpace(value) == "" {
		return "", fail("%s must be a file path.", where)
	}
	path := filepath.ToSlash(filepath.Clean(strings.TrimSpace(value)))
	path = strings.TrimPrefix(path, "./")
	if filepath.IsAbs(path) || path == ".." || strings.HasPrefix(path, "../") || strings.Contains(path, "\x00") {
		return "", fail("%s %q must stay inside the extension's folder.", where, value)
	}
	return path, nil
}

func textField(raw map[string]any, key, where string, max int) (string, error) {
	v, ok := raw[key]
	if !ok {
		return "", fail("%s.%s must be a non-empty string.", where, key)
	}
	s, ok := v.(string)
	if !ok || strings.TrimSpace(s) == "" {
		return "", fail("%s.%s must be a non-empty string.", where, key)
	}
	s = strings.TrimSpace(s)
	if len(s) > max {
		s = s[:max]
	}
	return s, nil
}

func optTextField(raw map[string]any, key, where string, max int) (string, error) {
	v, ok := raw[key]
	if !ok || v == nil {
		return "", nil
	}
	return textField(raw, key, where, max)
}

func optBoolField(raw map[string]any, key, where string) (*bool, error) {
	v, ok := raw[key]
	if !ok || v == nil {
		return nil, nil
	}
	b, ok := v.(bool)
	if !ok {
		return nil, fail("%s.%s must be true or false.", where, key)
	}
	return &b, nil
}

func optNumberField(raw map[string]any, key, where string, min, max float64) (int, bool, error) {
	v, ok := raw[key]
	if !ok || v == nil {
		return 0, false, nil
	}
	n, ok := v.(float64)
	if !ok {
		return 0, false, fail("%s.%s must be a number.", where, key)
	}
	rounded := int(n + 0.5)
	if n < 0 {
		rounded = int(n - 0.5)
	}
	if float64(rounded) < min {
		rounded = int(min)
	}
	if float64(rounded) > max {
		rounded = int(max)
	}
	return rounded, true, nil
}

func partField(raw map[string]any, key, where string) (string, error) {
	s, err := textField(raw, key, where, 64)
	if err != nil {
		return "", err
	}
	if !partPattern.MatchString(s) {
		return "", fail("%s.%s %q may only hold letters, digits, dots, dashes and underscores.", where, key, s)
	}
	return s, nil
}

func objectList(value any, where string) ([]map[string]any, error) {
	if value == nil {
		return nil, nil
	}
	arr, ok := value.([]any)
	if !ok {
		return nil, fail("%s must be a list.", where)
	}
	if len(arr) > MaxContributeItems {
		return nil, fail("%s holds more than %d entries.", where, MaxContributeItems)
	}
	out := make([]map[string]any, 0, len(arr))
	for i, item := range arr {
		obj, ok := item.(map[string]any)
		if !ok {
			return nil, fail("%s[%d] must be an object.", where, i)
		}
		out = append(out, obj)
	}
	return out, nil
}

func uniqueIDs[T any](items []T, idOf func(T) string, where string) error {
	seen := map[string]struct{}{}
	for _, item := range items {
		id := idOf(item)
		if _, ok := seen[id]; ok {
			return fail("%s has two entries with the id %q.", where, id)
		}
		seen[id] = struct{}{}
	}
	return nil
}

func parseBarItems(value any, where string) ([]BarItem, error) {
	list, err := objectList(value, where)
	if err != nil {
		return nil, err
	}
	items := make([]BarItem, 0, len(list))
	for i, raw := range list {
		at := fmt.Sprintf("%s[%d]", where, i)
		id, err := partField(raw, "id", at)
		if err != nil {
			return nil, err
		}
		title, err := textField(raw, "title", at, 200)
		if err != nil {
			return nil, err
		}
		item := BarItem{ID: id, Title: title}
		if icon, err := optTextField(raw, "icon", at, 120); err != nil {
			return nil, err
		} else if icon != "" {
			if strings.Contains(icon, ".") {
				clean, err := CleanFile(icon, at+".icon")
				if err != nil {
					return nil, err
				}
				item.Icon = clean
			} else {
				item.Icon = icon
			}
		}
		if raw["command"] != nil {
			cmd, err := partField(raw, "command", at)
			if err != nil {
				return nil, err
			}
			item.Command = cmd
		}
		if raw["entry"] != nil {
			entry, err := CleanFile(fmt.Sprint(raw["entry"]), at+".entry")
			if err != nil {
				return nil, err
			}
			item.Entry = entry
		}
		if item.Command == "" && item.Entry == "" {
			return nil, fail("%s needs a \"command\" to run or an \"entry\" page to open.", at)
		}
		if w, ok, err := optNumberField(raw, "width", at, 160, 900); err != nil {
			return nil, err
		} else if ok {
			item.Width = w
		}
		if h, ok, err := optNumberField(raw, "height", at, 80, 900); err != nil {
			return nil, err
		} else if ok {
			item.Height = h
		}
		if b, err := optBoolField(raw, "hidden", at); err != nil {
			return nil, err
		} else if b != nil {
			item.Hidden = *b
		}
		if o, ok, err := optNumberField(raw, "order", at, -1000, 1000); err != nil {
			return nil, err
		} else if ok {
			item.Order = o
		}
		items = append(items, item)
	}
	if err := uniqueIDs(items, func(b BarItem) string { return b.ID }, where); err != nil {
		return nil, err
	}
	return items, nil
}

func knownBaseTheme(base string) bool {
	for _, b := range BaseThemes {
		if b == base {
			return true
		}
	}
	return false
}

func knownStyleScope(scope string) bool {
	for _, s := range StyleScopes {
		if s == scope {
			return true
		}
	}
	return false
}

func parseStringMap(raw any, where string) (map[string]string, error) {
	if raw == nil {
		return nil, nil
	}
	obj, ok := raw.(map[string]any)
	if !ok {
		return nil, fail("%s must be an object.", where)
	}
	out := map[string]string{}
	for k, v := range obj {
		s, ok := v.(string)
		if !ok {
			return nil, fail("%s.%s must be a string.", where, k)
		}
		out[k] = s
	}
	return out, nil
}

func parseAnyMap(raw any, where string) (map[string]map[string]any, error) {
	if raw == nil {
		return nil, nil
	}
	obj, ok := raw.(map[string]any)
	if !ok {
		return nil, fail("%s must be an object.", where)
	}
	out := map[string]map[string]any{}
	for k, v := range obj {
		inner, ok := v.(map[string]any)
		if !ok {
			return nil, fail("%s.%s must be an object.", where, k)
		}
		out[k] = inner
	}
	return out, nil
}

func parseThemes(value any) ([]Theme, error) {
	list, err := objectList(value, "contributes.themes")
	if err != nil {
		return nil, err
	}
	out := make([]Theme, 0, len(list))
	for i, item := range list {
		where := fmt.Sprintf("contributes.themes[%d]", i)
		id, err := partField(item, "id", where)
		if err != nil {
			return nil, err
		}
		label, err := textField(item, "label", where, 80)
		if err != nil {
			return nil, err
		}
		base, err := optTextField(item, "base", where, 40)
		if err != nil {
			return nil, err
		}
		if base == "" {
			base = "dark"
		}
		if known, ok := baseThemeAliases[base]; ok {
			base = known
		}
		if !knownBaseTheme(base) {
			return nil, fail("%s.base must be one of %s.", where, strings.Join(BaseThemes, ", "))
		}
		colors, err := parseStringMap(item["colors"], where+".colors")
		if err != nil {
			return nil, err
		}
		if colors == nil {
			colors = map[string]string{}
		}
		term, err := parseStringMap(item["terminal"], where+".terminal")
		if err != nil {
			return nil, err
		}
		theme := Theme{ID: id, Label: label, Base: base, Colors: colors, Terminal: term}
		if err := parseThemeExtras(item, where, &theme); err != nil {
			return nil, err
		}
		out = append(out, theme)
	}
	if err := uniqueIDs(out, func(t Theme) string { return t.ID }, "contributes.themes"); err != nil {
		return nil, err
	}
	return out, nil
}

// parseIconThemes reads contributes.iconThemes and checks that each theme's
// iconTheme names one of them.
func parseIconThemes(value any, themes []Theme) ([]IconTheme, error) {
	list, err := objectList(value, "contributes.iconThemes")
	if err != nil {
		return nil, err
	}
	out := make([]IconTheme, 0, len(list))
	for i, item := range list {
		where := fmt.Sprintf("contributes.iconThemes[%d]", i)
		id, err := partField(item, "id", where)
		if err != nil {
			return nil, err
		}
		label, err := textField(item, "label", where, 60)
		if err != nil {
			return nil, err
		}
		path, err := cleanTypedFile(item["path"], where+".path", jsonFile, ".json")
		if err != nil {
			return nil, err
		}
		it := IconTheme{ID: id, Label: label, Path: path}
		if item["icons"] != nil {
			if it.Icons, err = cleanTypedFile(item["icons"], where+".icons", jsonFile, ".json"); err != nil {
				return nil, err
			}
		}
		out = append(out, it)
	}
	if err := uniqueIDs(out, func(t IconTheme) string { return t.ID }, "contributes.iconThemes"); err != nil {
		return nil, err
	}
	for i, t := range themes {
		if t.IconTheme != "" && !slices.ContainsFunc(out, func(it IconTheme) bool { return it.ID == t.IconTheme }) {
			return nil, fail("contributes.themes[%d].iconTheme %q isn't one of contributes.iconThemes.", i, t.IconTheme)
		}
	}
	return out, nil
}

// openKinds are what a command's open can name.
var openKinds = []string{"panel", "dialog", "window", "sidebar", "theme", "iconTheme"}

// isOpenTarget reports whether a command's open is like "panel:board".
func isOpenTarget(value string) bool {
	kind, id, _ := strings.Cut(value, ":")
	return slices.Contains(openKinds, kind) && partPattern.MatchString(id)
}

// warn notes a mistake the extension can run without: it is logged, and said
// by app_extension_validate, but installs made before the check keep loading.
func (c *Contributes) warn(format string, args ...any) {
	c.warnings = append(c.warnings, fmt.Sprintf(format, args...))
}

// settingHolds reports whether a value fits a setting's type.
func settingHolds(s Setting, value any) bool {
	switch s.Type {
	case "boolean":
		_, ok := value.(bool)
		return ok
	case "number":
		_, ok := value.(float64)
		return ok
	case "string":
		text, ok := value.(string)
		return ok && len(text) <= 4000
	case "select":
		text, ok := value.(string)
		return ok && slices.ContainsFunc(s.Options, func(o SettingOption) bool { return o.Value == text })
	}
	return false
}

func parseStyles(value any) ([]Style, error) {
	// A bare path is a stylesheet for every window.
	if arr, ok := value.([]any); ok {
		full := make([]any, len(arr))
		for i, item := range arr {
			full[i] = item
			if path, ok := item.(string); ok {
				full[i] = map[string]any{"file": path}
			}
		}
		value = full
	}
	list, err := objectList(value, "contributes.styles")
	if err != nil {
		return nil, err
	}
	out := make([]Style, 0, len(list))
	for i, item := range list {
		where := fmt.Sprintf("contributes.styles[%d]", i)
		file, err := CleanFile(fmt.Sprint(item["file"]), where+".file")
		if err != nil {
			return nil, err
		}
		style := Style{File: file}
		if wins, ok := item["windows"].([]any); ok {
			if len(wins) > MaxContributeItems {
				return nil, fail("%s.windows holds more than %d entries.", where, MaxContributeItems)
			}
			for j, w := range wins {
				s, ok := w.(string)
				if !ok || strings.TrimSpace(s) == "" {
					return nil, fail("%s.windows[%d] must be a non-empty string.", where, j)
				}
				s = strings.TrimSpace(s)
				if !knownStyleScope(s) {
					return nil, fail("%s.windows[%d] must be one of %s.", where, j, strings.Join(StyleScopes, ", "))
				}
				style.Windows = append(style.Windows, s)
			}
		} else if item["windows"] != nil {
			return nil, fail("%s.windows must be a list.", where)
		}
		out = append(out, style)
	}
	return out, nil
}

func parseDialogs(value any) ([]Dialog, error) {
	list, err := objectList(value, "contributes.dialogs")
	if err != nil {
		return nil, err
	}
	out := make([]Dialog, 0, len(list))
	for i, item := range list {
		where := fmt.Sprintf("contributes.dialogs[%d]", i)
		id, err := partField(item, "id", where)
		if err != nil {
			return nil, err
		}
		title, err := textField(item, "title", where, 80)
		if err != nil {
			return nil, err
		}
		entry, err := CleanFile(fmt.Sprint(item["entry"]), where+".entry")
		if err != nil {
			return nil, err
		}
		d := Dialog{ID: id, Title: title, Entry: entry}
		if w, ok, err := optNumberField(item, "width", where, 200, 1600); err != nil {
			return nil, err
		} else if ok {
			d.Width = w
		}
		if h, ok, err := optNumberField(item, "height", where, 120, 1200); err != nil {
			return nil, err
		} else if ok {
			d.Height = h
		}
		out = append(out, d)
	}
	if err := uniqueIDs(out, func(d Dialog) string { return d.ID }, "contributes.dialogs"); err != nil {
		return nil, err
	}
	return out, nil
}

var chatLangPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]*$`)

func parseChatAction(item map[string]any, where string) (ChatAction, error) {
	id, err := partField(item, "id", where)
	if err != nil {
		return ChatAction{}, err
	}
	title, err := textField(item, "title", where, 80)
	if err != nil {
		return ChatAction{}, err
	}
	command, err := textField(item, "command", where, 120)
	if err != nil {
		return ChatAction{}, err
	}
	action := ChatAction{ID: id, Title: title, Command: command}
	if icon, err := optTextField(item, "icon", where, 120); err != nil {
		return ChatAction{}, err
	} else {
		action.Icon = icon
	}
	return action, nil
}

func parseChat(value any) (*ChatContribute, error) {
	if value == nil {
		return nil, nil
	}
	raw, ok := value.(map[string]any)
	if !ok {
		return nil, fail("contributes.chat must be an object.")
	}
	out := &ChatContribute{}

	blocks, err := objectList(raw["blocks"], "contributes.chat.blocks")
	if err != nil {
		return nil, err
	}
	langs := map[string]struct{}{}
	for i, item := range blocks {
		where := fmt.Sprintf("contributes.chat.blocks[%d]", i)
		lang, err := textField(item, "language", where, 40)
		if err != nil {
			return nil, err
		}
		lang = strings.ToLower(lang)
		if !chatLangPattern.MatchString(lang) {
			return nil, fail("%s.language %q must be a lowercase word.", where, lang)
		}
		if _, dup := langs[lang]; dup {
			return nil, fail("contributes.chat.blocks has two entries for language %q.", lang)
		}
		langs[lang] = struct{}{}
		entry, err := CleanFile(fmt.Sprint(item["entry"]), where+".entry")
		if err != nil {
			return nil, err
		}
		block := ChatBlock{Language: lang, Entry: entry}
		if h, ok, err := optNumberField(item, "height", where, 40, 1200); err != nil {
			return nil, err
		} else if ok {
			block.Height = h
		}
		out.Blocks = append(out.Blocks, block)
	}

	composer, err := objectList(raw["composerActions"], "contributes.chat.composerActions")
	if err != nil {
		return nil, err
	}
	for i, item := range composer {
		action, err := parseChatAction(item, fmt.Sprintf("contributes.chat.composerActions[%d]", i))
		if err != nil {
			return nil, err
		}
		out.ComposerActions = append(out.ComposerActions, action)
	}
	if err := uniqueIDs(out.ComposerActions, func(a ChatAction) string { return a.ID }, "contributes.chat.composerActions"); err != nil {
		return nil, err
	}

	messages, err := objectList(raw["messageActions"], "contributes.chat.messageActions")
	if err != nil {
		return nil, err
	}
	for i, item := range messages {
		where := fmt.Sprintf("contributes.chat.messageActions[%d]", i)
		action, err := parseChatAction(item, where)
		if err != nil {
			return nil, err
		}
		on, err := optTextField(item, "on", where, 20)
		if err != nil {
			return nil, err
		}
		if on == "" {
			on = "both"
		}
		if on != "user" && on != "assistant" && on != "both" {
			return nil, fail("%s.on must be \"user\", \"assistant\" or \"both\".", where)
		}
		out.MessageActions = append(out.MessageActions, MessageAction{ChatAction: action, On: on})
	}
	if err := uniqueIDs(out.MessageActions, func(a MessageAction) string { return a.ID }, "contributes.chat.messageActions"); err != nil {
		return nil, err
	}

	if raw["timeline"] != nil {
		tl, ok := raw["timeline"].(map[string]any)
		if !ok {
			return nil, fail("contributes.chat.timeline must be an object.")
		}
		entry, err := CleanFile(fmt.Sprint(tl["entry"]), "contributes.chat.timeline.entry")
		if err != nil {
			return nil, err
		}
		title, err := optTextField(tl, "title", "contributes.chat.timeline", 80)
		if err != nil {
			return nil, err
		}
		out.Timeline = &ChatTimeline{Entry: entry, Title: title}
	}

	if len(out.Blocks) == 0 && len(out.ComposerActions) == 0 && len(out.MessageActions) == 0 && out.Timeline == nil {
		return nil, nil
	}
	return out, nil
}

func parseBots(value any) (*BotsContribute, error) {
	if value == nil {
		return nil, nil
	}
	raw, ok := value.(map[string]any)
	if !ok {
		return nil, fail("contributes.bots must be an object.")
	}
	out := &BotsContribute{}
	faces, err := objectList(raw["faces"], "contributes.bots.faces")
	if err != nil {
		return nil, err
	}
	for i, item := range faces {
		where := fmt.Sprintf("contributes.bots.faces[%d]", i)
		id, err := partField(item, "id", where)
		if err != nil {
			return nil, err
		}
		label, err := textField(item, "label", where, 80)
		if err != nil {
			return nil, err
		}
		image, err := CleanFile(fmt.Sprint(item["image"]), where+".image")
		if err != nil {
			return nil, err
		}
		face := BotFace{ID: id, Label: label, Image: image}
		if color, err := optTextField(item, "color", where, 40); err != nil {
			return nil, err
		} else {
			face.Color = color
		}
		states, err := parseStringMap(item["states"], where+".states")
		if err != nil {
			return nil, err
		}
		if states != nil {
			clean := map[string]string{}
			for k, v := range states {
				path, err := CleanFile(v, where+".states."+k)
				if err != nil {
					return nil, err
				}
				clean[k] = path
			}
			face.States = clean
		}
		out.Faces = append(out.Faces, face)
	}
	if err := uniqueIDs(out.Faces, func(f BotFace) string { return f.ID }, "contributes.bots.faces"); err != nil {
		return nil, err
	}
	poses, err := parseAnyMap(raw["poses"], "contributes.bots.poses")
	if err != nil {
		return nil, err
	}
	out.Poses = poses
	moods, err := parseAnyMap(raw["moods"], "contributes.bots.moods")
	if err != nil {
		return nil, err
	}
	out.Moods = moods
	if len(out.Faces) == 0 && len(out.Poses) == 0 && len(out.Moods) == 0 {
		return nil, nil
	}
	return out, nil
}

func parseOrbs(value any) (*OrbsContribute, error) {
	if value == nil {
		return nil, nil
	}
	raw, ok := value.(map[string]any)
	if !ok {
		return nil, fail("contributes.orbs must be an object.")
	}
	states, err := parseStringMap(raw["states"], "contributes.orbs.states")
	if err != nil {
		return nil, err
	}
	if len(states) == 0 {
		return nil, fail("contributes.orbs.states needs at least one entry.")
	}
	clean := map[string]string{}
	for k, v := range states {
		path, err := CleanFile(v, "contributes.orbs.states."+k)
		if err != nil {
			return nil, err
		}
		clean[k] = path
	}
	label, err := optTextField(raw, "label", "contributes.orbs", 40)
	if err != nil {
		return nil, err
	}
	tint, err := optBoolField(raw, "tint", "contributes.orbs")
	if err != nil {
		return nil, err
	}
	return &OrbsContribute{Label: label, Tint: tint != nil && *tint, States: clean}, nil
}

func parseContributes(value any) (Contributes, error) {
	out := Contributes{}
	if value == nil {
		return out, nil
	}
	raw, ok := value.(map[string]any)
	if !ok {
		return out, fail("contributes must be an object.")
	}

	themes, err := parseThemes(raw["themes"])
	if err != nil {
		return out, err
	}
	out.Themes = themes

	if out.IconThemes, err = parseIconThemes(raw["iconThemes"], themes); err != nil {
		return out, err
	}

	styles, err := parseStyles(raw["styles"])
	if err != nil {
		return out, err
	}
	out.Styles = styles

	fonts, err := parseFonts(raw["fonts"], "contributes.fonts")
	if err != nil {
		return out, err
	}
	out.Fonts = fonts

	titleBar, err := parseBarItems(raw["titleBar"], "contributes.titleBar")
	if err != nil {
		return out, err
	}
	out.TitleBar = titleBar

	bottomRaw, err := objectList(raw["bottomBar"], "contributes.bottomBar")
	if err != nil {
		return out, err
	}
	bottomItems, err := parseBarItems(raw["bottomBar"], "contributes.bottomBar")
	if err != nil {
		return out, err
	}
	for i, item := range bottomItems {
		bbi := BottomBarItem{BarItem: item}
		if align, _ := bottomRaw[i]["align"].(string); align != "" {
			if align != "left" && align != "right" {
				return out, fail("contributes.bottomBar[%d].align must be \"left\" or \"right\".", i)
			}
			bbi.Align = align
		}
		for _, tb := range titleBar {
			if tb.ID == bbi.ID {
				return out, fail("contributes.bottomBar[%d].id %q is already a title-bar item's.", i, bbi.ID)
			}
		}
		out.BottomBar = append(out.BottomBar, bbi)
	}

	sideList, err := objectList(raw["sidebar"], "contributes.sidebar")
	if err != nil {
		return out, err
	}
	for i, item := range sideList {
		where := fmt.Sprintf("contributes.sidebar[%d]", i)
		id, err := partField(item, "id", where)
		if err != nil {
			return out, err
		}
		// ui.setVisible names what it shows by id alone.
		if slices.ContainsFunc(out.TitleBar, func(b BarItem) bool { return b.ID == id }) ||
			slices.ContainsFunc(out.BottomBar, func(b BottomBarItem) bool { return b.ID == id }) {
			out.warn("%s.id %q is already a title-bar or bottom-bar item's, so ui.setVisible moves both.", where, id)
		}
		title, err := textField(item, "title", where, 40)
		if err != nil {
			return out, err
		}
		entry, err := CleanFile(fmt.Sprint(item["entry"]), where+".entry")
		if err != nil {
			return out, err
		}
		side, err := optTextField(item, "side", where, 10)
		if err != nil {
			return out, err
		}
		if side == "" {
			side = "right"
		}
		if side != "left" && side != "right" {
			return out, fail("%s.side must be \"left\" or \"right\".", where)
		}
		view := SidebarView{ID: id, Title: title, Entry: entry, Side: side}
		if icon, err := optTextField(item, "icon", where, 120); err != nil {
			return out, err
		} else {
			view.Icon = icon
		}
		if placement, err := optTextField(item, "placement", where, 20); err != nil {
			return out, err
		} else if placement != "" {
			if placement != "tab" && placement != "top" && placement != "bottom" {
				return out, fail("%s.placement must be \"tab\", \"top\" or \"bottom\".", where)
			}
			view.Placement = placement
		}
		if when, err := optTextField(item, "when", where, 20); err != nil {
			return out, err
		} else if when != "" {
			if when != "git" {
				return out, fail("%s.when must be \"git\".", where)
			}
			view.When = when
		}
		if b, err := optBoolField(item, "hidden", where); err != nil {
			return out, err
		} else if b != nil {
			view.Hidden = *b
		}
		if h, ok, err := optNumberField(item, "height", where, 60, 800); err != nil {
			return out, err
		} else if ok {
			view.Height = h
		}
		if o, ok, err := optNumberField(item, "order", where, -1000, 1000); err != nil {
			return out, err
		} else if ok {
			view.Order = o
		}
		out.Sidebar = append(out.Sidebar, view)
	}
	if err := uniqueIDs(out.Sidebar, func(s SidebarView) string { return s.ID }, "contributes.sidebar"); err != nil {
		return out, err
	}

	cmdList, err := objectList(raw["commands"], "contributes.commands")
	if err != nil {
		return out, err
	}
	for i, item := range cmdList {
		where := fmt.Sprintf("contributes.commands[%d]", i)
		id, err := partField(item, "id", where)
		if err != nil {
			return out, err
		}
		title, err := textField(item, "title", where, 200)
		if err != nil {
			return out, err
		}
		cmd := Command{ID: id, Title: title}
		if icon, err := optTextField(item, "icon", where, 120); err != nil {
			return out, err
		} else {
			cmd.Icon = icon
		}
		if kb, err := optTextField(item, "keybinding", where, 40); err != nil {
			return out, err
		} else {
			cmd.Keybinding = kb
		}
		if open, err := optTextField(item, "open", where, 120); err != nil {
			return out, err
		} else if open != "" && !isOpenTarget(open) {
			out.warn("%s.open %q left out. It must look like \"panel:<id>\", with one of %s.", where, open, strings.Join(openKinds, ", "))
		} else {
			cmd.Open = open
		}
		out.Commands = append(out.Commands, cmd)
	}
	if err := uniqueIDs(out.Commands, func(c Command) string { return c.ID }, "contributes.commands"); err != nil {
		return out, err
	}

	settingsList, err := objectList(raw["settings"], "contributes.settings")
	if err != nil {
		return out, err
	}
	keys := map[string]struct{}{}
	for i, item := range settingsList {
		where := fmt.Sprintf("contributes.settings[%d]", i)
		key, err := partField(item, "key", where)
		if err != nil {
			return out, err
		}
		if _, dup := keys[key]; dup {
			return out, fail("contributes.settings has two entries with the same key.")
		}
		keys[key] = struct{}{}
		title, err := textField(item, "title", where, 60)
		if err != nil {
			return out, err
		}
		typ, err := textField(item, "type", where, 20)
		if err != nil {
			return out, err
		}
		if typ != "boolean" && typ != "string" && typ != "number" && typ != "select" {
			return out, fail("%s.type must be \"boolean\", \"string\", \"number\" or \"select\".", where)
		}
		setting := Setting{Key: key, Title: title, Type: typ}
		if desc, err := optTextField(item, "description", where, 120); err != nil {
			return out, err
		} else {
			setting.Description = desc
		}
		if typ == "select" {
			opts, err := objectList(item["options"], where+".options")
			if err != nil {
				return out, err
			}
			if len(opts) == 0 {
				return out, fail("%s.options needs at least one entry.", where)
			}
			for j, opt := range opts {
				ov, err := textField(opt, "value", fmt.Sprintf("%s.options[%d]", where, j), 80)
				if err != nil {
					return out, err
				}
				ol, err := textField(opt, "label", fmt.Sprintf("%s.options[%d]", where, j), 80)
				if err != nil {
					return out, err
				}
				setting.Options = append(setting.Options, SettingOption{Value: ov, Label: ol})
			}
		}
		if def, ok := item["default"]; ok && def != nil {
			if settingHolds(setting, def) {
				setting.Default = def
			} else {
				out.warn("%s.default left out: it doesn't fit the setting's type.", where)
			}
		}
		out.Settings = append(out.Settings, setting)
	}

	panelList, err := objectList(raw["panels"], "contributes.panels")
	if err != nil {
		return out, err
	}
	for i, item := range panelList {
		where := fmt.Sprintf("contributes.panels[%d]", i)
		id, err := partField(item, "id", where)
		if err != nil {
			return out, err
		}
		title, err := textField(item, "title", where, 60)
		if err != nil {
			return out, err
		}
		entry, err := CleanFile(fmt.Sprint(item["entry"]), where+".entry")
		if err != nil {
			return out, err
		}
		panel := Panel{ID: id, Title: title, Entry: entry}
		if icon, err := optTextField(item, "icon", where, 120); err != nil {
			return out, err
		} else {
			panel.Icon = icon
		}
		out.Panels = append(out.Panels, panel)
	}
	if err := uniqueIDs(out.Panels, func(p Panel) string { return p.ID }, "contributes.panels"); err != nil {
		return out, err
	}

	winList, err := objectList(raw["windows"], "contributes.windows")
	if err != nil {
		return out, err
	}
	for i, item := range winList {
		where := fmt.Sprintf("contributes.windows[%d]", i)
		id, err := partField(item, "id", where)
		if err != nil {
			return out, err
		}
		title, err := textField(item, "title", where, 80)
		if err != nil {
			return out, err
		}
		entry, err := CleanFile(fmt.Sprint(item["entry"]), where+".entry")
		if err != nil {
			return out, err
		}
		win := Window{ID: id, Title: title, Entry: entry}
		if w, ok, err := optNumberField(item, "width", where, 120, 4000); err != nil {
			return out, err
		} else if ok {
			win.Width = w
		}
		if h, ok, err := optNumberField(item, "height", where, 80, 4000); err != nil {
			return out, err
		} else if ok {
			win.Height = h
		}
		if w, ok, err := optNumberField(item, "minWidth", where, 120, 4000); err != nil {
			return out, err
		} else if ok {
			win.MinWidth = w
		}
		if h, ok, err := optNumberField(item, "minHeight", where, 80, 4000); err != nil {
			return out, err
		} else if ok {
			win.MinHeight = h
		}
		if b, err := optBoolField(item, "resizable", where); err != nil {
			return out, err
		} else if b != nil {
			win.Resizable = b
		}
		if b, err := optBoolField(item, "frame", where); err != nil {
			return out, err
		} else if b != nil {
			win.Frame = b
		}
		if b, err := optBoolField(item, "transparent", where); err != nil {
			return out, err
		} else if b != nil {
			win.Transparent = b
		}
		if b, err := optBoolField(item, "alwaysOnTop", where); err != nil {
			return out, err
		} else if b != nil {
			win.AlwaysOnTop = b
		}
		out.Windows = append(out.Windows, win)
	}
	if err := uniqueIDs(out.Windows, func(w Window) string { return w.ID }, "contributes.windows"); err != nil {
		return out, err
	}

	dialogs, err := parseDialogs(raw["dialogs"])
	if err != nil {
		return out, err
	}
	out.Dialogs = dialogs

	chat, err := parseChat(raw["chat"])
	if err != nil {
		return out, err
	}
	out.Chat = chat

	bots, err := parseBots(raw["bots"])
	if err != nil {
		return out, err
	}
	out.Bots = bots

	orbs, err := parseOrbs(raw["orbs"])
	if err != nil {
		return out, err
	}
	out.Orbs = orbs

	if ed := raw["editor"]; ed != nil {
		obj, ok := ed.(map[string]any)
		if !ok {
			return out, fail("contributes.editor must be an object.")
		}
		b, err := optBoolField(obj, "lineNotes", "contributes.editor")
		if err != nil {
			return out, err
		}
		if b != nil && *b {
			out.Editor = &EditorContribute{LineNotes: true}
		}
	}

	toolList, err := objectList(raw["tools"], "contributes.tools")
	if err != nil {
		return out, err
	}
	toolNames := map[string]struct{}{}
	for i, item := range toolList {
		where := fmt.Sprintf("contributes.tools[%d]", i)
		name, err := textField(item, "name", where, 41)
		if err != nil {
			return out, err
		}
		if !toolPattern.MatchString(name) {
			return out, fail("%s.name %q must be lowercase letters, digits and underscores.", where, name)
		}
		if _, dup := toolNames[name]; dup {
			return out, fail("contributes.tools has two tools with the same name.")
		}
		toolNames[name] = struct{}{}
		desc, err := textField(item, "description", where, 1200)
		if err != nil {
			return out, err
		}
		tool := Tool{Name: name, Description: desc}
		if raw := item["inputSchema"]; raw != nil {
			schema, _ := raw.(map[string]any)
			if schema != nil && schema["type"] == nil {
				schema["type"] = "object"
			}
			if schema["type"] != "object" {
				out.warn("%s.inputSchema left out. It must be a JSON Schema of type \"object\".", where)
			} else {
				if _, ok := schema["properties"].(map[string]any); !ok {
					schema["properties"] = map[string]any{}
				}
				tool.InputSchema = schema
			}
		}
		out.Tools = append(out.Tools, tool)
	}

	return out, nil
}

// ParseManifest validates a decoded qterm-extension.json object.
func ParseManifest(value any) (Manifest, error) {
	raw, ok := value.(map[string]any)
	if !ok {
		return Manifest{}, fail("%s must hold a JSON object.", ManifestFileName)
	}
	version, _ := raw["manifestVersion"].(float64)
	if int(version) != ManifestVersion {
		return Manifest{}, fail("manifestVersion must be %d.", ManifestVersion)
	}
	id, err := textField(raw, "id", "manifest", 48)
	if err != nil {
		return Manifest{}, err
	}
	if !idPattern.MatchString(id) {
		return Manifest{}, fail("id %q must be 2–48 lowercase letters, digits and dashes, starting with a letter or digit.", id)
	}
	name, err := textField(raw, "name", "manifest", 80)
	if err != nil {
		return Manifest{}, err
	}
	ver, err := textField(raw, "version", "manifest", 40)
	if err != nil {
		return Manifest{}, err
	}
	desc, err := optTextField(raw, "description", "manifest", 400)
	if err != nil {
		return Manifest{}, err
	}
	author, err := optTextField(raw, "author", "manifest", 120)
	if err != nil {
		return Manifest{}, err
	}
	homepage, err := optTextField(raw, "homepage", "manifest", 400)
	if err != nil {
		return Manifest{}, err
	}
	var main string
	if raw["main"] != nil {
		main, err = CleanFile(fmt.Sprint(raw["main"]), "manifest.main")
		if err != nil {
			return Manifest{}, err
		}
	}
	rawCaps, ok := raw["capabilities"].([]any)
	if raw["capabilities"] == nil {
		rawCaps = []any{}
	} else if !ok {
		return Manifest{}, fail("capabilities must be a list.")
	}
	seen := map[string]struct{}{}
	caps := make([]string, 0, len(rawCaps))
	var warnings []string
	for _, c := range rawCaps {
		s, ok := c.(string)
		if !ok {
			return Manifest{}, fail("capabilities must be a list of strings.")
		}
		// One this app doesn't know (from a newer one) is left out, not
		// granted, rather than failing the whole extension.
		if !knownCapability(s) {
			warnings = append(warnings, fmt.Sprintf("Unknown capability %q left out. Known: %s.", s, strings.Join(Capabilities, ", ")))
			continue
		}
		if _, dup := seen[s]; dup {
			continue
		}
		seen[s] = struct{}{}
		caps = append(caps, s)
	}
	contributes, err := parseContributes(raw["contributes"])
	if err != nil {
		return Manifest{}, err
	}
	warnings = append(warnings, contributes.warnings...)
	if len(contributes.Tools) > 0 {
		hasTools := false
		for _, c := range caps {
			if c == "agent:tools" {
				hasTools = true
				break
			}
		}
		if !hasTools {
			return Manifest{}, fail("contributes.tools needs the \"agent:tools\" capability.")
		}
		if main == "" {
			return Manifest{}, fail("contributes.tools needs a \"main\" script to answer them.")
		}
	}
	if contributes.Editor != nil && contributes.Editor.LineNotes {
		if !hasCap(caps, "files:read") {
			return Manifest{}, fail("contributes.editor.lineNotes needs the \"files:read\" capability.")
		}
		if main == "" {
			return Manifest{}, fail("contributes.editor.lineNotes needs a \"main\" script to answer them.")
		}
	}
	screenshots, err := parseScreenshots(raw["screenshots"])
	if err != nil {
		return Manifest{}, err
	}
	return Manifest{
		ManifestVersion: ManifestVersion,
		Screenshots:     screenshots,
		Warnings:        warnings,
		ID:              id,
		Name:            name,
		Version:         ver,
		Description:     desc,
		Author:          author,
		Homepage:        homepage,
		Main:            main,
		Capabilities:    caps,
		Contributes:     contributes,
	}, nil
}

// ReadManifest loads and parses qterm-extension.json from dir.
func ReadManifest(dir string) (Manifest, error) {
	path := filepath.Join(dir, ManifestFileName)
	raw, err := os.ReadFile(path)
	if err != nil {
		return Manifest{}, fail("No %s in %s.", ManifestFileName, dir)
	}
	var parsed any
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return Manifest{}, fail("%s is not valid JSON: %v", ManifestFileName, err)
	}
	m, err := ParseManifest(parsed)
	if err != nil {
		return Manifest{}, err
	}
	if err := loadThemeAssets(dir, &m); err != nil {
		return Manifest{}, err
	}
	return m, nil
}

func hasCap(caps []string, want string) bool {
	for _, c := range caps {
		if c == want {
			return true
		}
	}
	return false
}

// MaxScreenshots caps manifest.screenshots.
const MaxScreenshots = 8

var imageFile = regexp.MustCompile(`(?i)\.(png|jpe?g|gif|webp|avif)$`)

func parseScreenshots(value any) ([]string, error) {
	if value == nil {
		return nil, nil
	}
	arr, ok := value.([]any)
	if !ok {
		return nil, fail("screenshots must be a list of image files.")
	}
	if len(arr) > MaxScreenshots {
		return nil, fail("screenshots can list at most %d images.", MaxScreenshots)
	}
	out := make([]string, 0, len(arr))
	for i, v := range arr {
		s, ok := v.(string)
		if !ok {
			return nil, fail("screenshots[%d] must be a file path.", i)
		}
		path, err := CleanFile(s, fmt.Sprintf("screenshots[%d]", i))
		if err != nil {
			return nil, err
		}
		if !imageFile.MatchString(path) {
			return nil, fail("screenshots[%d] %q must be a .png, .jpg, .gif, .webp or .avif.", i, path)
		}
		out = append(out, path)
	}
	return out, nil
}
