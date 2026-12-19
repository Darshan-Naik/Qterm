package appext

import (
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// Validate reads a folder's manifest without installing anything and checks
// that every file it names is there: what an agent writing an extension
// checks its work against.
func Validate(folder string) (Manifest, error) {
	abs, err := filepath.Abs(strings.TrimSpace(folder))
	if err != nil {
		return Manifest{}, err
	}
	root, err := ManifestRoot(abs)
	if err != nil {
		return Manifest{}, err
	}
	m, err := ReadManifest(root)
	if err != nil {
		return Manifest{}, err
	}
	if missing := MissingFiles(root, m); len(missing) > 0 {
		return m, fmt.Errorf("The manifest names files that aren't there: %s.", strings.Join(missing, ", "))
	}
	return m, nil
}

// MissingFiles lists every file the manifest names that root lacks.
func MissingFiles(root string, m Manifest) []string {
	seen := map[string]bool{}
	var missing []string
	check := func(file string) {
		file = strings.TrimSpace(file)
		if file == "" || seen[file] {
			return
		}
		seen[file] = true
		if _, err := os.Stat(filepath.Join(root, filepath.FromSlash(file))); err != nil {
			missing = append(missing, file)
		}
	}
	c := m.Contributes
	check(m.Main)
	for _, s := range m.Screenshots {
		check(s)
	}
	for _, s := range c.Styles {
		check(s.File)
	}
	for _, f := range themeFiles(c) {
		check(f[0])
	}
	for _, t := range c.TitleBar {
		check(t.Entry)
	}
	for _, t := range c.BottomBar {
		check(t.Entry)
	}
	for _, s := range c.Sidebar {
		check(s.Entry)
	}
	for _, p := range c.Panels {
		check(p.Entry)
	}
	for _, w := range c.Windows {
		check(w.Entry)
	}
	for _, d := range c.Dialogs {
		check(d.Entry)
	}
	if c.Chat != nil {
		for _, b := range c.Chat.Blocks {
			check(b.Entry)
		}
		if c.Chat.Timeline != nil {
			check(c.Chat.Timeline.Entry)
		}
	}
	if c.Bots != nil {
		for _, f := range c.Bots.Faces {
			check(f.Image)
			for _, img := range sortedValues(f.States) {
				check(img)
			}
		}
	}
	if c.Orbs != nil {
		for _, img := range sortedValues(c.Orbs.States) {
			check(img)
		}
	}
	return missing
}

func sortedValues(m map[string]string) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	out := make([]string, 0, len(keys))
	for _, k := range keys {
		out = append(out, m[k])
	}
	return out
}
