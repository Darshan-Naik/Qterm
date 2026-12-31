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

// requestNotifications has the system ask, once. After a refusal, the user's or
// macOS's own, it opens the app's notification switch in System Settings.
func (a *App) requestNotifications() {
	switch notificationsPermission() {
	case sysperm.Unset:
		if notify.AskAuth() {
			return
		}
	case sysperm.Denied:
	default:
		return
	}
	_ = exec.Command("open", sysperm.NotificationsPane(sysperm.AppBundleID())).Start()
}
