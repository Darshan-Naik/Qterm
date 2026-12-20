package agentusage

// WindowKind is what a limit window measures: a plan window by its length,
// or spend beyond the plan (extra), which only matters once the plan's own
// windows are spent.
type WindowKind string

const (
	WindowKindSession WindowKind = "session"
	WindowKindDaily   WindowKind = "daily"
	WindowKindWeekly  WindowKind = "weekly"
	WindowKindMonthly WindowKind = "monthly"
	WindowKindExtra   WindowKind = "extra"
)

const (
	dayMinutes   = 1440
	weekMinutes  = 7 * dayMinutes
	monthMinutes = 28 * dayMinutes
)

// windowKindForMinutes sizes a plan window from its length, for providers
// that report minutes. Empty when the length is unknown.
func windowKindForMinutes(minutes float64) WindowKind {
	switch {
	case minutes <= 0:
		return ""
	case minutes < dayMinutes:
		return WindowKindSession
	case minutes < weekMinutes:
		return WindowKindDaily
	case minutes < monthMinutes:
		return WindowKindWeekly
	}
	return WindowKindMonthly
}

// tagged returns w with its kind and scope set.
func (w Window) tagged(kind WindowKind, scoped bool) Window {
	w.Kind, w.Scoped = kind, scoped
	return w
}
