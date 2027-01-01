package main

// The engine asks these of whatever it runs under. In the app they are windows
// and dialogs, through Wails (native_*.go, !engine). In the engine alone they
// do nothing, and say so (native_none.go). Nothing else may reach for a window:
// TestTheEngineKnowsNoWindows fails if the engine comes to need Wails.

// systemAsk is a question in the system's own dialog: for when no page is
// there to ask it in.
type systemAsk struct {
	title, message string
	yes, no        string
	// other is a third answer, which onOther hears.
	other   string
	onOther func()
	warning bool
	// yesIsDefault has Return agree. Otherwise it declines.
	yesIsDefault bool
}

type fileDialogFilter struct {
	DisplayName string
	Pattern     string
}
