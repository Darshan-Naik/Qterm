package main

import (
	"strings"

	"qterm/internal/config"
)

// motionChangedEvent tells every window (overlays included) the motion level changed.
const motionChangedEvent = "motion:changed"

// SaveMotionLevel stores the animation level (system, full, reduced or off) and
// broadcasts it so floating windows follow without a reload.
func (a *App) SaveMotionLevel(level string) error {
	level = config.NormalizeMotionLevel(strings.TrimSpace(level))
	if a.store == nil {
		return nil
	}
	err := a.store.Update(func(cfg *config.AppConfig) {
		if level == config.DefaultMotionLevel {
			cfg.MotionLevel = ""
			return
		}
		cfg.MotionLevel = level
	})
	if err != nil {
		return err
	}
	a.emit(motionChangedEvent, level)
	return nil
}

// motionTurnedDown is true when the user, or the Mac they left it to, wants
// less than full motion.
func (a *App) motionTurnedDown() bool {
	switch config.NormalizeMotionLevel(a.store.Get().MotionLevel) {
	case config.MotionFull:
		return false
	case config.MotionSystem:
		return systemReducesMotion()
	default:
		return true
	}
}
