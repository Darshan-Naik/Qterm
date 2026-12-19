package main

import (
	"os/exec"

	"qterm/internal/notify"
	"qterm/internal/sysperm"
)

// notificationsPermission reads whether macOS lets the app show notifications.
func notificationsPermission() sysperm.State {
	return sysperm.NotificationState(notify.AuthStatus())
}

// requestNotifications asks the system once; after a refusal it opens the
// app's notification switch in System Settings.
func (a *App) requestNotifications() {
	switch notificationsPermission() {
	case sysperm.Unset:
		if a.poster != nil {
			a.poster.RequestAuth()
		}
	case sysperm.Denied:
		_ = exec.Command("open", sysperm.NotificationsPane(sysperm.AppBundleID())).Start()
	}
}
