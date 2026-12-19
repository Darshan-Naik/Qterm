//go:build !darwin

package sysperm

// Get returns unsupported states off macOS.
func Get() Snapshot {
	return Snapshot{
		Accessibility:        Unsupported,
		ScreenRecording:      Unsupported,
		Microphone:           Unsupported,
		Camera:               Unsupported,
		Notifications:        Unsupported,
		ComputerUseAvailable: false,
		KeepAwakeLidClosed:   Unsupported,
	}
}

// Request is a no-op off macOS.
func Request(id ID) Snapshot {
	_ = id
	return Get()
}

// AuthorizeLidClosed is unnecessary off macOS.
func AuthorizeLidClosed() AuthResult {
	return AuthResult{OK: true}
}
