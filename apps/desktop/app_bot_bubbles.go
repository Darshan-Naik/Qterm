package main

import (
	"qterm/internal/config"
)

// Each bot chooses whether it has a floating face; one switch over all of them
// turns the faces off together. The switch is saved rather than read off the
// screen: the faces step aside while one of the app's windows is in front, which is
// where the switch is used from.

// botBubblesOn reports whether bots' faces may show at all.
func (a *App) botBubblesOn() bool {
	return a != nil && a.store != nil && config.BotBubblesEnabled(a.store.Get())
}

// revealBotBubble shows a bot's face unless faces are off or stepping aside.
func (a *App) revealBotBubble(botID string) {
	if a.botBubblesOn() && !a.workInFront() {
		_ = a.ShowBotBubble(botID)
	}
}

// SaveBotBubbles turns every bot's floating face on or off. Turning them on
// brings back the ones put away.
func (a *App) SaveBotBubbles(on bool) error {
	if a == nil || a.store == nil {
		return nil
	}
	if err := a.updateSetting(func(cfg *config.AppConfig) { cfg.BotBubbles = boolPtr(on) }); err != nil {
		return err
	}
	if on {
		a.clearAllBotPutAway()
	} else {
		a.HideAllBotOverlays()
	}
	if a.app != nil {
		a.emit("bot-overlay:enabled", on)
	}
	return a.SyncBotOverlays()
}

// ToggleBotBubbles flips that switch and answers with where it now stands.
func (a *App) ToggleBotBubbles() (bool, error) {
	on := !a.botBubblesOn()
	return on, a.SaveBotBubbles(on)
}
