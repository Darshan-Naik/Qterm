//go:build !engine

package main

import (
	"qterm/internal/browser"
)

// Camera and microphone in the built-in browser: the tab that asked shows the
// question, and answers are kept per site.

const (
	eventBrowserPermission        = "browser:permission"
	eventBrowserPermissionSettled = "browser:permission-settled"
)

func (a *App) startBrowserPermissions() {
	p := browser.NewPermissions(a.store.DataDir())
	p.Ask = func(r browser.PermissionRequest) { a.emit(eventBrowserPermission, r) }
	p.Settled = func(r browser.PermissionRequest) { a.emit(eventBrowserPermissionSettled, r) }
	a.browserPerms = p
}

func (e browserEvents) MediaRequest(tabID, origin string, camera, microphone bool, settle func(allow bool)) {
	if e.app.browserPerms == nil {
		settle(false)
		return
	}
	var wanted []browser.SitePermission
	if camera {
		wanted = append(wanted, browser.PermissionCamera)
	}
	if microphone {
		wanted = append(wanted, browser.PermissionMicrophone)
	}
	e.app.browserPerms.Request(tabID, origin, wanted, settle)
}

// BrowserAnswerPermission answers a page asking for the camera or microphone.
func (a *App) BrowserAnswerPermission(id string, allow, remember bool) {
	if a.browserPerms != nil {
		a.browserPerms.Answer(id, allow, remember)
	}
}

// BrowserHasPermissions reports whether answers are kept for a site.
func (a *App) BrowserHasPermissions(origin string) bool {
	return a.browserPerms != nil && a.browserPerms.Has(origin)
}

// BrowserResetPermissions drops the answers kept for a site.
func (a *App) BrowserResetPermissions(origin string) {
	if a.browserPerms != nil {
		a.browserPerms.Reset(origin)
	}
}
