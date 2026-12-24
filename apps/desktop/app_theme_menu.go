package main

import (
	"slices"
	"strings"
	"sync"

	"qterm/internal/config"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// themeChangedEvent tells every window which theme is on: a built-in theme's
// id, or an extension theme's key.
const themeChangedEvent = "theme:changed"

const (
	maxMenuThemes       = 50
	maxMenuThemeKeyLen  = 200
	maxMenuThemeNameLen = 80
)

// MenuTheme is one entry of the Theme menu. A built-in theme's key is its id;
// an extension's holds a colon, so the two never collide.
type MenuTheme struct {
	Key   string `json:"key"`
	Label string `json:"label"`
}

// MenuThemes is what the main window reports: the theme that is on, and the
// extension themes to list after the built-in ones.
type MenuThemes struct {
	Current    string      `json:"current"`
	Extensions []MenuTheme `json:"extensions"`
}

type themeMenuState struct {
	mu       sync.Mutex
	reported MenuThemes
}

var builtinMenuThemes = []MenuTheme{
	{Key: "system", Label: "System"},
	{Key: "dark", Label: "Dark"},
	{Key: "modern-dark", Label: "Modern Dark"},
	{Key: "light", Label: "Light"},
}

func hasMenuTheme(themes []MenuTheme, key string) bool {
	return slices.ContainsFunc(themes, func(t MenuTheme) bool { return t.Key == key })
}

// clean drops entries the menu can't show and falls back to a listed theme.
func (m MenuThemes) clean() MenuThemes {
	out := MenuThemes{Current: strings.TrimSpace(m.Current)}
	for _, t := range m.Extensions {
		key, label := strings.TrimSpace(t.Key), strings.TrimSpace(t.Label)
		if key == "" || label == "" || len(key) > maxMenuThemeKeyLen || hasMenuTheme(out.Extensions, key) {
			continue
		}
		if r := []rune(label); len(r) > maxMenuThemeNameLen {
			label = string(r[:maxMenuThemeNameLen])
		}
		out.Extensions = append(out.Extensions, MenuTheme{Key: key, Label: label})
		if len(out.Extensions) == maxMenuThemes {
			break
		}
	}
	if !hasMenuTheme(builtinMenuThemes, out.Current) && !hasMenuTheme(out.Extensions, out.Current) {
		out.Current = config.DefaultTheme
	}
	return out
}

// menuThemes is the last report, or the saved theme until the first one.
func (a *App) menuThemes() MenuThemes {
	a.themes.mu.Lock()
	reported := a.themes.reported
	a.themes.mu.Unlock()
	if reported.Current != "" {
		return reported
	}
	return MenuThemes{Current: a.GetConfig().Theme}.clean()
}

// ReportThemes keeps the Theme menu and the other windows on the main window's
// theme. The main window owns the choice, so picks made in the menu come back
// through here too, which is what keeps the mark on the right entry.
func (a *App) ReportThemes(themes MenuThemes) {
	next := themes.clean()
	a.themes.mu.Lock()
	prev := a.themes.reported
	a.themes.reported = next
	a.themes.mu.Unlock()
	if next.Current != prev.Current {
		a.emit(themeChangedEvent, next.Current)
	}
	if a.app == nil || !a.menuSetup {
		return
	}
	if next.Current == prev.Current && slices.Equal(next.Extensions, prev.Extensions) {
		return
	}
	// The marks span two radio groups, so the menu is rebuilt with them set
	// rather than one item being checked in place.
	application.InvokeAsync(func() { a.app.Menu.Set(a.buildAppMenu()) })
}

// fillThemeMenu lists every theme there is to pick, the current one marked.
func (a *App) fillThemeMenu(menu *application.Menu) {
	themes := a.menuThemes()
	add := func(t MenuTheme) {
		menu.AddRadio(t.Label, t.Key == themes.Current).OnClick(func(_ *application.Context) {
			a.emit("app:theme", t.Key)
		})
	}
	for _, t := range builtinMenuThemes {
		add(t)
	}
	if len(themes.Extensions) == 0 {
		return
	}
	menu.AddSeparator()
	for _, t := range themes.Extensions {
		add(t)
	}
}
