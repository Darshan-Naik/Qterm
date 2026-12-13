package main

import (
	"fmt"

	"qterm/internal/account"
)

func (a *App) accountStore() *account.Store {
	if a.store == nil {
		return nil
	}
	if a.accounts == nil {
		a.accounts = account.NewStore(a.store.DataDir())
	}
	return a.accounts
}

// GetAccountProfile returns the local Settings account (name and photo).
func (a *App) GetAccountProfile() (account.Profile, error) {
	s := a.accountStore()
	if s == nil {
		return account.Profile{}, errAppNotReady()
	}
	return s.Get()
}

// SetAccountName updates the local account display name.
func (a *App) SetAccountName(name string) account.Result {
	s := a.accountStore()
	if s == nil {
		return account.Result{OK: false, Error: "App is not ready."}
	}
	return s.SetName(name)
}

// ChooseAccountPhoto opens a file picker and stores a JPEG photo.
func (a *App) ChooseAccountPhoto() account.Result {
	s := a.accountStore()
	if s == nil {
		return account.Result{OK: false, Error: "App is not ready."}
	}
	path, err := a.openFileDialog("Choose a photo", []fileDialogFilter{
		{DisplayName: "JPEG images", Pattern: "*.jpg;*.jpeg"},
	})
	if err != nil {
		return account.Result{OK: false, Error: err.Error()}
	}
	if path == "" {
		return account.Result{OK: false, Error: "No file selected."}
	}
	return s.SetPhotoFromFile(path)
}

// HasMacAccountPhoto reports whether the macOS user account has a readable login photo.
func (a *App) HasMacAccountPhoto() bool {
	return account.HasMacUserPhoto()
}

// UseMacAccountPhoto imports the macOS login user's JPEGPhoto into the local account profile.
func (a *App) UseMacAccountPhoto() (account.Profile, error) {
	s := a.accountStore()
	if s == nil {
		return account.Profile{}, errAppNotReady()
	}
	if _, err := s.Get(); err != nil {
		return account.Profile{}, err
	}
	photo, err := account.ReadMacUserPhoto()
	if err != nil {
		return account.Profile{}, err
	}
	res := s.SetPhoto(&photo)
	if !res.OK {
		return account.Profile{}, fmt.Errorf("%s", res.Error)
	}
	return s.Get()
}

// RemoveAccountPhoto clears the account photo.
func (a *App) RemoveAccountPhoto() account.Result {
	s := a.accountStore()
	if s == nil {
		return account.Result{OK: false, Error: "App is not ready."}
	}
	return s.SetPhoto(nil)
}
