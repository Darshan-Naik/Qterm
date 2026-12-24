// Package loginitem toggles "open at login" with the OS login items list.
package loginitem

// LaunchArg is passed to the app when the OS opens it at login.
const LaunchArg = "--launched-at-login"

// Status is whether the OS supports the feature and whether it is enabled.
type Status struct {
	Supported bool `json:"supported"`
	Enabled   bool `json:"enabled"`
}

// Get returns the current open-at-login status.
func Get() Status {
	return get()
}

// Set enables or disables open-at-login. Unsupported platforms are a no-op.
func Set(enabled bool) Status {
	return set(enabled)
}
