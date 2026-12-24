package main

import (
	"errors"
	"sync"
	"time"

	"qterm/internal/browser"
	"qterm/internal/browser/webkit"
	"qterm/internal/keychain"
)

// Saved passwords in the built-in browser. Kept in package state, made once
// the browser starts.

const (
	eventBrowserPasswordOffer = "browser:password-offer"
	eventBrowserPasswords     = "browser:passwords-changed"
	passwordClipboardKept     = 60 * time.Second
)

var (
	browserPasswordsMu sync.Mutex
	browserPasswordsP  *browser.Passwords
)

func (a *App) browserPasswords() *browser.Passwords {
	browserPasswordsMu.Lock()
	defer browserPasswordsMu.Unlock()
	return browserPasswordsP
}

// startBrowserPasswords sets up saving and filling before any tab is made,
// since the page script is added as each tab's view is created.
func (a *App) startBrowserPasswords() {
	p := browser.NewPasswords(a.store.DataDir(), browser.KeychainSealer)
	p.Reply = webkit.PasswordEval
	p.Offer = func(o browser.PasswordOffer) { a.emit(eventBrowserPasswordOffer, o) }
	browserPasswordsMu.Lock()
	browserPasswordsP = p
	browserPasswordsMu.Unlock()
	webkit.SetPasswordScript(browser.PasswordScript, p.HandleMessage)
}

// browserPageSettled: a tab finished loading a page, which is when a sign-in
// made on the page before it is offered for saving.
func (a *App) browserPageSettled(tabID string) {
	if p := a.browserPasswords(); p != nil {
		go p.Settle(tabID)
	}
}

func (a *App) browserTabGone(tabID string) {
	if p := a.browserPasswords(); p != nil {
		p.Forget(tabID)
	}
	if a.browserPerms != nil {
		a.browserPerms.Forget(tabID)
	}
}

func errPasswordsNotReady() error { return errors.New("the browser isn't ready yet") }

// BrowserPasswords lists saved sign-ins (without passwords) and the settings.
func (a *App) BrowserPasswords() browser.PasswordList {
	p := a.browserPasswords()
	if p == nil {
		return browser.PasswordList{Accounts: []browser.PasswordAccount{}, NeverSites: []string{}}
	}
	return p.List()
}

// BrowserPasswordAnswer replies to an offer to save a sign-in: save, never or dismiss.
func (a *App) BrowserPasswordAnswer(offerID, answer string) error {
	p := a.browserPasswords()
	if p == nil {
		return errPasswordsNotReady()
	}
	if err := p.Answer(offerID, answer); err != nil {
		return err
	}
	if answer != browser.PasswordDismiss {
		a.emit(eventBrowserPasswords, nil)
	}
	return nil
}

// BrowserPasswordRemove deletes a saved sign-in.
func (a *App) BrowserPasswordRemove(id string) {
	if p := a.browserPasswords(); p != nil {
		p.Remove(id)
		a.emit(eventBrowserPasswords, nil)
	}
}

// BrowserPasswordsOfferToSave turns the offer to save sign-ins on or off.
func (a *App) BrowserPasswordsOfferToSave(on bool) {
	if p := a.browserPasswords(); p != nil {
		p.SetOfferToSave(on)
		a.emit(eventBrowserPasswords, nil)
	}
}

// BrowserPasswordAllowSite offers to save sign-ins again on a site set to never.
func (a *App) BrowserPasswordAllowSite(origin string) {
	if p := a.browserPasswords(); p != nil {
		p.AllowSite(origin)
		a.emit(eventBrowserPasswords, nil)
	}
}

// BrowserPasswordCopy puts a saved password on the clipboard once the Mac's
// owner confirms, and takes it off again after a minute if it's still there.
func (a *App) BrowserPasswordCopy(id string) error {
	p := a.browserPasswords()
	if p == nil || a.app == nil {
		return errPasswordsNotReady()
	}
	if err := keychain.ConfirmOwner("copy a saved password"); err != nil {
		return err
	}
	pw, err := p.Reveal(id)
	if err != nil {
		return err
	}
	a.app.Clipboard.SetText(pw)
	time.AfterFunc(passwordClipboardKept, func() {
		if cur, ok := a.app.Clipboard.Text(); ok && cur == pw {
			a.app.Clipboard.SetText("")
		}
	})
	return nil
}

// BrowserImportPasswords imports saved passwords from an external browser profile.
func (a *App) BrowserImportPasswords(browserID, profileDir string) browser.PasswordImportResult {
	res := browser.ImportExternalPasswords(browserID, profileDir, a.browserPasswords())
	if res.Imported > 0 {
		a.emit(eventBrowserPasswords, nil)
	}
	return res
}
