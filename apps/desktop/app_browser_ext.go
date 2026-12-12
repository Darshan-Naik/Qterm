package main

import (
	"qterm/internal/browser"
	"qterm/internal/browser/webkit"
)

const fullDiskAccessURL = "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"

func (a *App) browserExtManager() (*browser.ExtensionManager, error) {
	if a.browserExt == nil {
		return nil, errBrowserNotReady()
	}
	return a.browserExt, nil
}

// BrowserExternalProfiles returns importable profiles found in installed desktop browsers.
func (a *App) BrowserExternalProfiles() browser.ExternalBrowserProfiles {
	return browser.ListExternalBrowserProfiles()
}

// BrowserImportCookies copies and decrypts cookies from an external browser profile
// into the built-in browser's cookie store.
func (a *App) BrowserImportCookies(browserID, profileDir string) browser.CookieImportResult {
	return browser.ImportExternalCookies(browserID, profileDir)
}

// BrowserImportHistory imports recent visits from an external browser profile for
// address-bar suggestions.
func (a *App) BrowserImportHistory(browserID, profileDir string) browser.HistoryImportResult {
	return browser.ImportExternalHistory(browserID, profileDir, a.browserHist)
}

// BrowserOpenFullDiskAccessSettings opens macOS Privacy & Security -> Full Disk Access.
func (a *App) BrowserOpenFullDiskAccessSettings() error {
	return a.openSystemURL(fullDiskAccessURL)
}

// BrowserExtensionsSupported reports whether native WebKit extensions are available.
func (a *App) BrowserExtensionsSupported() bool {
	return webkit.ExtensionsSupported()
}

// BrowserListExtensions lists installed browser extensions.
func (a *App) BrowserListExtensions() []browser.BrowserExtension {
	if a.browserExt == nil {
		return []browser.BrowserExtension{}
	}
	return a.browserExt.List()
}

// BrowserListExternalExtensions lists installable extensions inside an external browser profile.
func (a *App) BrowserListExternalExtensions(browserID, profileDir string) []browser.ExternalExtension {
	if a.browserExt == nil {
		return []browser.ExternalExtension{}
	}
	return a.browserExt.ListExternalExtensions(browserID, profileDir)
}

// BrowserInstallExtensionFromStore downloads and installs an extension from the Chrome Web Store.
func (a *App) BrowserInstallExtensionFromStore(input string) browser.ExtensionInstallResult {
	em, err := a.browserExtManager()
	if err != nil {
		return browser.ExtensionInstallResult{Error: err.Error()}
	}
	res := em.InstallFromStore(input)
	if res.OK {
		a.emit("browser:extensions", nil)
	}
	return res
}

// BrowserPickUnpackedExtensionFolder opens a native folder picker for loading an unpacked extension.
func (a *App) BrowserPickUnpackedExtensionFolder() (string, error) {
	if a.app == nil {
		return "", errBrowserNotReady()
	}
	dialog := a.app.Dialog.OpenFile()
	if win, ok := a.mainWindow(); ok {
		dialog.AttachToWindow(win)
	}
	path, err := dialog.
		SetTitle("Load unpacked extension").
		SetButtonText("Select").
		CanChooseDirectories(true).
		CanChooseFiles(false).
		PromptForSingleSelection()
	if err != nil {
		return "", nil
	}
	return path, nil
}

// BrowserAddUnpackedExtension registers an unpacked extension folder on disk.
func (a *App) BrowserAddUnpackedExtension(dir string) browser.ExtensionInstallResult {
	em, err := a.browserExtManager()
	if err != nil {
		return browser.ExtensionInstallResult{Error: err.Error()}
	}
	res := em.AddUnpacked(dir)
	if res.OK {
		a.emit("browser:extensions", nil)
	}
	return res
}

// BrowserImportExternalExtension copies an extension from an external browser profile.
func (a *App) BrowserImportExternalExtension(browserID, profileDir, extID string) browser.ExtensionInstallResult {
	em, err := a.browserExtManager()
	if err != nil {
		return browser.ExtensionInstallResult{Error: err.Error()}
	}
	res := em.ImportFromExternal(browserID, profileDir, extID)
	if res.OK {
		a.emit("browser:extensions", nil)
	}
	return res
}

// BrowserSetExtensionEnabled enables or disables an installed browser extension.
func (a *App) BrowserSetExtensionEnabled(key string, enabled bool) (*browser.BrowserExtension, error) {
	em, err := a.browserExtManager()
	if err != nil {
		return nil, err
	}
	ext, err := em.SetEnabled(key, enabled)
	if err == nil {
		a.emit("browser:extensions", nil)
	}
	return ext, err
}

// BrowserReloadExtension reloads an installed browser extension.
func (a *App) BrowserReloadExtension(key string) (*browser.BrowserExtension, error) {
	em, err := a.browserExtManager()
	if err != nil {
		return nil, err
	}
	ext, err := em.Reload(key)
	if err == nil {
		a.emit("browser:extensions", nil)
	}
	return ext, err
}

// BrowserRemoveExtension removes an installed browser extension.
func (a *App) BrowserRemoveExtension(key string) error {
	em, err := a.browserExtManager()
	if err != nil {
		return err
	}
	if err := em.Remove(key); err != nil {
		return err
	}
	a.emit("browser:extensions", nil)
	return nil
}

// BrowserOpenExtensionPage opens a running extension's popup or options page in a window.
func (a *App) BrowserOpenExtensionPage(key, kind string) error {
	em, err := a.browserExtManager()
	if err != nil {
		return err
	}
	return em.OpenPage(key, kind)
}
