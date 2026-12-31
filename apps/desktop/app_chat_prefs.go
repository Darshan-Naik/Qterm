package main

import "qterm/internal/config"

// SaveComposerGlow turns the chat box's working glow on or off.
func (a *App) SaveComposerGlow(on bool) error {
	if a.store == nil {
		return errAppNotReady()
	}
	return a.updateSetting(func(cfg *config.AppConfig) {
		if on == config.DefaultComposerGlow {
			cfg.ComposerGlow = nil
			return
		}
		cfg.ComposerGlow = boolPtr(on)
	})
}
