package main

import (
	"qterm/internal/config"
	"qterm/internal/sysperm"
)

// GetSystemPermissions returns macOS privacy grants for the Permissions page.
func (a *App) GetSystemPermissions() sysperm.Snapshot {
	snap := sysperm.Get()
	snap.ComputerUseAvailable = a.computerUseAvailable()
	snap.Notifications = notificationsPermission()
	return snap
}

// RequestSystemPermission prompts or opens System Settings for one grant.
func (a *App) RequestSystemPermission(id string) sysperm.Snapshot {
	if sysperm.ID(id) == sysperm.Notifications {
		a.requestNotifications()
		return a.GetSystemPermissions()
	}
	snap := sysperm.Request(sysperm.ID(id))
	snap.ComputerUseAvailable = a.computerUseAvailable()
	snap.Notifications = notificationsPermission()
	return snap
}

// AuthorizeKeepAwakeLid installs the one-time admin rule for lid-closed keep-awake.
func (a *App) AuthorizeKeepAwakeLid() sysperm.AuthResult {
	return sysperm.AuthorizeLidClosed()
}

// GetComputerUse reports whether agents may use other apps.
func (a *App) GetComputerUse() bool {
	if a.store == nil {
		return false
	}
	return config.BoolOr(a.store.Get().ComputerUse, false)
}

// SaveComputerUse persists the computer-use preference.
func (a *App) SaveComputerUse(on bool) error {
	if a.store == nil {
		return errAppNotReady()
	}
	if !on {
		// The helper goes too, rather than idling with its grants.
		a.stopComputerUse()
	}
	return a.updateSetting(func(cfg *config.AppConfig) {
		if !on {
			cfg.ComputerUse = nil
			return
		}
		v := true
		cfg.ComputerUse = &v
	})
}
