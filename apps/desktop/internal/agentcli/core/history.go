package core

// HistoryDeleter is an adapter that can erase one conversation from the
// agent's own records, so it can't be found or resumed from the agent's side
// once the app has deleted it. Adapters without it keep their history.
type HistoryDeleter interface {
	// DeleteSession reports whether anything was removed.
	DeleteSession(sessionID string) (bool, error)
}

// TranscriptLocator is an adapter whose conversations live in a file the app
// can read (for searching what was said). "" means none on disk yet.
type TranscriptLocator interface {
	TranscriptPath(cwd, sessionID string) string
}

// AsHistoryDeleter returns the delete surface when the adapter has one.
func AsHistoryDeleter(a Adapter) (HistoryDeleter, bool) {
	d, ok := a.(HistoryDeleter)
	return d, ok && d != nil
}

// AsTranscriptLocator returns the transcript lookup when the adapter has one.
func AsTranscriptLocator(a Adapter) (TranscriptLocator, bool) {
	l, ok := a.(TranscriptLocator)
	return l, ok && l != nil
}

// TranscriptLister is an adapter that can list every conversation file it
// keeps, so the history search can look inside all of them, and say which
// session a file is.
type TranscriptLister interface {
	TranscriptFiles() []string
	TranscriptSession(path string) (Session, bool)
}

// AsTranscriptLister returns the listing surface when the adapter has one.
func AsTranscriptLister(a Adapter) (TranscriptLister, bool) {
	l, ok := a.(TranscriptLister)
	return l, ok && l != nil
}
