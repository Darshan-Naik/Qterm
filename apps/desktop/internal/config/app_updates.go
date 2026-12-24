package config

// DefaultInstallUpdatesWhenIdle restarts into a downloaded update by itself
// once the app has been left alone.
const DefaultInstallUpdatesWhenIdle = true

// InstallUpdatesWhenIdleEnabled reports whether the app may restart itself
// into a downloaded update.
func InstallUpdatesWhenIdleEnabled(cfg AppConfig) bool {
	return BoolOr(cfg.InstallUpdatesWhenIdle, DefaultInstallUpdatesWhenIdle)
}
