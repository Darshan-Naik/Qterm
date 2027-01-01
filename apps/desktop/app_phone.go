package main

import (
	"errors"

	"qterm/internal/phonedoor"
	"qterm/internal/webdoor"
)

// The same page on the user's phone, and any other device of theirs, over their
// own Tailscale. Who gets in, and how, is in internal/phonedoor and webdoor.

// phoneChangedEvent says there is something new to show of it. What is asked for.
const phoneChangedEvent = "phone:changed"

// ownWindowOnly are the calls only this computer's own window may make: they
// decide who gets in from elsewhere. A page in a browser, a device that was let
// in and the user's other computers can't. Nor does an agent or an extension
// get a way to them, so neither app_settings.go nor the tools have them, unlike
// every other setting.
var ownWindowOnly = map[string]bool{
	"SavePhoneAccess": true, "InvitePhone": true, "RemovePhone": true, "OpenInBrowser": true,
}

var errOwnWindowOnly = errors.New("That can only be done in Qterm's own window, on the computer itself.")

// makePhone sets up what such a device talks to. As makeWeb, and apart from it:
// each door has its own rules.
func (a *App) makePhone() {
	// A doodle is drawn by a script of its own, and that door's pages run none
	// but the app's.
	a.phonePages = a.pagesHost("DoodlePage")
	a.phoneDoor = &webdoor.Server{Serve: a.phonePages.Serve, Pages: builtPages()}
}

// startPhone opens it again, if it was open.
func (a *App) startPhone() {
	if a.phoneDoor == nil {
		return
	}
	a.phone = phonedoor.New(a.store.DataDir(), a.phoneDoor, func() { a.emit(phoneChangedEvent) })
	a.phone.Start()
}

func (a *App) closePhone() {
	if a.phone != nil {
		a.phone.Quit()
	}
	if a.phonePages != nil {
		a.phonePages.Close()
	}
}

// PhoneAccess says how things stand with using this Qterm from the user's other
// devices, and which were let in.
func (a *App) PhoneAccess() phonedoor.Status {
	if a.phone == nil {
		return phonedoor.Status{State: phonedoor.Missing, Devices: []phonedoor.Device{}}
	}
	return a.phone.Status()
}

// SavePhoneAccess turns it on or off. Off, every device's page is let go.
func (a *App) SavePhoneAccess(on bool) error {
	if a.phone == nil {
		return errNoPhone
	}
	if on {
		return a.phone.TurnOn()
	}
	return a.phone.TurnOff()
}

// InvitePhone gives an address that lets in the one device that opens it.
func (a *App) InvitePhone() (phonedoor.Invite, error) {
	if a.phone == nil {
		return phonedoor.Invite{}, errNoPhone
	}
	return a.phone.Invite()
}

// RemovePhone takes a device off, and ends the page it has open.
func (a *App) RemovePhone(id string) error {
	if a.phone == nil {
		return errNoPhone
	}
	return a.phone.Remove(id)
}

var errNoPhone = errors.New("This Qterm can't be used from a phone.")
