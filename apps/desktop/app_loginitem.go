package main

import "qterm/internal/loginitem"

// GetOpenAtLogin reports whether launch-at-login is supported and enabled.
func (a *App) GetOpenAtLogin() loginitem.Status {
	return loginitem.Get()
}

// SetOpenAtLogin enables or disables launch-at-login when the OS supports it.
func (a *App) SetOpenAtLogin(enabled bool) loginitem.Status {
	return loginitem.Set(enabled)
}
