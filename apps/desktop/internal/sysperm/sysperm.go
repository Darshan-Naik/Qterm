// Package sysperm reports and requests macOS privacy permissions for Settings.
package sysperm

// State is one permission’s grant.
type State string

const (
	Granted     State = "granted"
	Denied      State = "denied"
	Unset       State = "unset"
	Unsupported State = "unsupported"
)

// ID names a gated capability.
type ID string

const (
	Accessibility   ID = "accessibility"
	ScreenRecording ID = "screenRecording"
	Microphone      ID = "microphone"
	Camera          ID = "camera"
)

// Snapshot is everything the Permissions page shows.
type Snapshot struct {
	Accessibility        State `json:"accessibility"`
	ScreenRecording      State `json:"screenRecording"`
	Microphone           State `json:"microphone"`
	Camera               State `json:"camera"`
	ComputerUseAvailable bool  `json:"computerUseAvailable"`
	KeepAwakeLidClosed   State `json:"keepAwakeLidClosed"`
}

// AuthResult is the outcome of a one-time admin grant.
type AuthResult struct {
	OK      bool   `json:"ok"`
	Message string `json:"message,omitempty"`
}
