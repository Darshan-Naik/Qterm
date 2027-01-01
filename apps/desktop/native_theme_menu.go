//go:build !engine

package main

import (
	"github.com/wailsapp/wails/v3/pkg/application"
)

const ()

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
