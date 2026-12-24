//go:build !darwin

package sysperm

// ConfigureTCC is a no-op off macOS.
func ConfigureTCC(dataDir, appVersion string) {
	_, _ = dataDir, appVersion
}

// NoteTCCGrant is a no-op off macOS.
func NoteTCCGrant(service TCCService, granted bool) {
	_, _ = service, granted
}

// ResetTCC is a no-op off macOS.
func ResetTCC(service TCCService) error {
	_ = service
	return nil
}

// ClearStaleTCC is a no-op off macOS.
func ClearStaleTCC(speechGranted func() bool) {
	_ = speechGranted
}

// AppBundleID is empty off macOS.
func AppBundleID() string { return "" }

// OpenPane opens the privacy settings for service (macOS only).
func OpenPane(service TCCService) {}
