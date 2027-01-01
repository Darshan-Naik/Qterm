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
	Notifications   ID = "notifications"
)

// TCCService names a macOS TCC privacy service understood by tccutil.
type TCCService string

const (
	TCCAccessibility     TCCService = "Accessibility"
	TCCScreenCapture     TCCService = "ScreenCapture"
	TCCMicrophone        TCCService = "Microphone"
	TCCCamera            TCCService = "Camera"
	TCCSpeechRecognition TCCService = "SpeechRecognition"
)

// TCCService maps a permission ID to its tccutil service name.
func (id ID) TCCService() TCCService {
	switch id {
	case Accessibility:
		return TCCAccessibility
	case ScreenRecording:
		return TCCScreenCapture
	case Microphone:
		return TCCMicrophone
	case Camera:
		return TCCCamera
	default:
		return ""
	}
}

// step is how to ask for a permission that isn't there.
type step int

const (
	// bySystem has macOS ask in its own dialog, which leads to System Settings.
	bySystem step = iota
	// inSettings opens the page of System Settings where it is switched on.
	inSettings
)

// nextStep is one of the two, never both at once: the dialog has a button to the
// same page. The dialog comes first, as only what has asked is on that page;
// asked again, the user has been there and wants the page.
func nextStep(state State, asked bool) step {
	if asked || state != Unset {
		return inSettings
	}
	return bySystem
}

// Snapshot is everything the Permissions page shows.
type Snapshot struct {
	Accessibility        State `json:"accessibility"`
	ScreenRecording      State `json:"screenRecording"`
	Microphone           State `json:"microphone"`
	Camera               State `json:"camera"`
	Notifications        State `json:"notifications"`
	ComputerUseAvailable bool  `json:"computerUseAvailable"`
	KeepAwakeLidClosed   State `json:"keepAwakeLidClosed"`
}

// AuthResult is the outcome of a one-time admin grant.
type AuthResult struct {
	OK      bool   `json:"ok"`
	Message string `json:"message,omitempty"`
}

// NotificationState maps the notification center's answer onto a State.
// Unknown (no notification center, as in a dev build) is Unsupported.
func NotificationState(status string) State {
	switch status {
	case "granted":
		return Granted
	case "denied":
		return Denied
	case "unset":
		return Unset
	default:
		return Unsupported
	}
}

// NotificationsPane is the System Settings pane for one app's notifications.
func NotificationsPane(bundleID string) string {
	url := "x-apple.systempreferences:com.apple.Notifications-Settings.extension"
	if bundleID != "" {
		url += "?id=" + bundleID
	}
	return url
}
