package appwin

// Stable window names for the multi-window foundation.
// Create windows lazily via Registry.Ensure; only Main is required at startup.
const (
	Main   = "main"
	Review = "review"
	Prompt = "prompt"
)
