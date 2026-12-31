package main

import (
	"encoding/base64"
	"strings"

	"qterm/internal/config"
)

func (a *App) GetConfig() config.AppConfig {
	if a.store == nil {
		return config.DefaultConfig()
	}
	return a.store.Get()
}

func (a *App) SaveTheme(theme string) error {
	if a.store == nil {
		return nil
	}
	return a.store.Update(func(cfg *config.AppConfig) {
		cfg.Theme = theme
	})
}

func (a *App) CompleteSetup() error {
	if a.store == nil {
		return nil
	}
	return a.store.Update(func(cfg *config.AppConfig) {
		cfg.SetupComplete = true
	})
}

func (a *App) SaveShell(shell string) error {
	a.pty.SetShell(shell)
	return a.updateSetting(func(cfg *config.AppConfig) {
		cfg.Shell = shell
	})
}

func (a *App) SaveFontSize(size int) error {
	if size < config.MinFontSize {
		size = config.MinFontSize
	}
	if size > config.MaxFontSize {
		size = config.MaxFontSize
	}
	return a.updateSetting(func(cfg *config.AppConfig) {
		cfg.FontSize = size
	})
}

func (a *App) SaveDefaultIDE(name string) error {
	return a.store.Update(func(cfg *config.AppConfig) {
		cfg.DefaultIDE = strings.TrimSpace(name)
	})
}

func (a *App) SaveKeybindings(bindings config.KeybindingOverrides) error {
	err := a.updateSetting(func(cfg *config.AppConfig) {
		if len(bindings) == 0 {
			cfg.Keybindings = nil
			return
		}
		cfg.Keybindings = bindings
	})
	a.rebuildAppMenu()
	return err
}

func (a *App) SaveSnippets(snippets []config.Snippet) error {
	return a.store.Update(func(cfg *config.AppConfig) {
		cfg.Snippets = config.SanitizeSnippets(snippets)
	})
}

func (a *App) SaveLayout(key string, layout config.SplitNode) error {
	var removed config.SplitNode
	err := a.store.Update(func(cfg *config.AppConfig) {
		if cfg.Layouts == nil {
			cfg.Layouts = config.LayoutStore{}
		}
		if layout.Type == "" {
			removed = cfg.Layouts[key]
			delete(cfg.Layouts, key)
			return
		}
		cfg.Layouts[key] = layout
	})
	if err == nil && layout.Type == "" {
		a.closeBrowserTabsRemovedWithLayout(removed)
	}
	return err
}

func (a *App) GetLayout(key string) config.SplitNode {
	if a.store == nil {
		return config.SplitNode{}
	}
	layouts := a.store.Get().Layouts
	if layouts == nil {
		return config.SplitNode{}
	}
	return layouts[key]
}

func (a *App) SaveActiveScope(scope string) error {
	return a.store.Update(func(cfg *config.AppConfig) {
		cfg.ActiveScope = scope
	})
}

func (a *App) SaveUIPrefs(prefs config.UIPrefs) error {
	changed := false
	err := a.store.Update(func(cfg *config.AppConfig) {
		open := prefs.SidebarOpen
		cfg.SidebarOpen = &open
		cfg.SidebarWidth = config.ClampSidebarWidth(prefs.SidebarWidth)
		nextZoom := config.ClampUiZoom(prefs.UiZoom)
		nextGroupBy := config.NormalizeSidebarGroupBy(prefs.SidebarGroupBy)
		nextLayout := config.NormalizeSidebarLayout(prefs.SidebarLayout)
		if cfg.UiZoom != nextZoom || cfg.SidebarGroupBy != nextGroupBy || cfg.SidebarLayout != nextLayout {
			changed = true
		}
		cfg.UiZoom = nextZoom
		cfg.ZenMode = prefs.ZenMode
		if prefs.CollapsedProjects == nil {
			cfg.CollapsedProjects = map[string]bool{}
		} else {
			cfg.CollapsedProjects = prefs.CollapsedProjects
		}
		if prefs.SidebarFooter == nil {
			cfg.SidebarFooter = []string{}
		} else {
			cfg.SidebarFooter = prefs.SidebarFooter
		}
		cfg.SidebarGroupBy = nextGroupBy
		cfg.SidebarLayout = nextLayout
		cfg.ProjectRailWidth = config.ClampProjectRailWidth(prefs.ProjectRailWidth)
	})
	if err == nil && changed {
		a.emit(settingsChangedEvent)
	}
	return err
}

// SaveBarLayout stores how the title and bottom bars are arranged. Nil puts
// every item back where it starts out.
func (a *App) SaveBarLayout(layout *config.BarLayout) error {
	layout = config.NormalizeBarLayout(layout)
	return a.store.Update(func(cfg *config.AppConfig) {
		cfg.BarLayout = layout
	})
}

// GetScrollback returns base64 terminal output history and a sequence number
// so the UI can ignore duplicate live events already covered by the snapshot.
func (a *App) GetScrollback(sessionID string) map[string]any {
	if a.scrollback == nil {
		return map[string]any{"data": "", "seq": 0}
	}
	data, seq := a.scrollback.Snapshot(sessionID)
	if len(data) == 0 {
		return map[string]any{"data": "", "seq": seq}
	}
	return map[string]any{
		"data": base64.StdEncoding.EncodeToString(data),
		"seq":  seq,
	}
}

// SearchScrollback finds sessions whose output/prompt text contains query.
// Returns [{sessionId, snippet}, …] for the quick-open palette.
func (a *App) SearchScrollback(query string, sessionIDs []string) []map[string]any {
	if a.scrollback == nil {
		return nil
	}
	hits := a.scrollback.Search(query, sessionIDs)
	if len(hits) == 0 {
		return nil
	}
	out := make([]map[string]any, len(hits))
	for i, h := range hits {
		out[i] = map[string]any{
			"sessionId": h.SessionID,
			"snippet":   h.Snippet,
		}
	}
	return out
}
