package main

import (
	"runtime"

	"qterm/internal/config"
	"qterm/internal/sysperm"
)

// GetSystemPermissions returns macOS privacy grants for the Permissions page.
func (a *App) GetSystemPermissions() sysperm.Snapshot {
	snap := sysperm.Get()
	// macOS builds are wired for the native helper; Linux only when a stub/helper is present.
	if runtime.GOOS == "darwin" {
		snap.ComputerUseAvailable = true
	} else if a.computer != nil {
		snap.ComputerUseAvailable = a.computer.Available()
	}
	return snap
}

// RequestSystemPermission prompts or opens System Settings for one grant.
func (a *App) RequestSystemPermission(id string) sysperm.Snapshot {
	return sysperm.Request(sysperm.ID(id))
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
	return a.store.Update(func(cfg *config.AppConfig) {
		if !on {
			cfg.ComputerUse = nil
			return
		}
		v := true
		cfg.ComputerUse = &v
	})
}
