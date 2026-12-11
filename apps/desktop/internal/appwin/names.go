package appwin

// Stable window names for the multi-window foundation.
// Create windows lazily via Registry.Ensure; only Main is required at startup.
const (
	Main    = "main"
	Review  = "review"
	Diff    = "diff"
	Browser = "browser"
	Session = "session"
	Prompt  = "prompt"
)

// PanelKinds are undockable workspace surfaces (not Main / Prompt).
var PanelKinds = []string{Review, Diff, Browser, Session}

// IsPanel reports whether name is an undockable panel window.
func IsPanel(name string) bool {
	switch name {
	case Review, Diff, Browser, Session:
		return true
	default:
		return false
	}
}
