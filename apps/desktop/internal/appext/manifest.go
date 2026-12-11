package appext

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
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

func parseContributes(value any) (Contributes, error) {
	out := Contributes{}
	if value == nil {
		return out, nil
	}
	raw, ok := value.(map[string]any)
	if !ok {
		return out, fail("contributes must be an object.")
	}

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
		} else if open != "" {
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
		if def, ok := item["default"]; ok {
			setting.Default = def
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
		out.Windows = append(out.Windows, win)
	}
	if err := uniqueIDs(out.Windows, func(w Window) string { return w.ID }, "contributes.windows"); err != nil {
		return out, err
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
		if schema, ok := item["inputSchema"].(map[string]any); ok {
			tool.InputSchema = schema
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
	for _, c := range rawCaps {
		s, ok := c.(string)
		if !ok || !knownCapability(s) {
			return Manifest{}, fail("Unknown capability %q. Known: %s.", c, strings.Join(Capabilities, ", "))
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
	return Manifest{
		ManifestVersion: ManifestVersion,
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
	return ParseManifest(parsed)
}
