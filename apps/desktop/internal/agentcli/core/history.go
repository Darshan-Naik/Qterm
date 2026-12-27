package core

import "qterm/internal/chat"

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

// RecordReader is a chat provider that can read a conversation from the files
// its agent keeps, without starting the agent: what can be asked for many
// conversations at once. Nothing on disk is nil and no error.
type RecordReader interface {
	ReadChatRecord(cwd, resumeID string) ([]chat.Item, error)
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

// SessionRenamer is an adapter that can put a name of the user's on a
// conversation in the agent's own records. It fails for one the agent hasn't
// written down yet.
type SessionRenamer interface {
	RenameSession(cwd, sessionID, name string) error
}

// AsSessionRenamer returns the rename surface when the adapter has one.
func AsSessionRenamer(a Adapter) (SessionRenamer, bool) {
	r, ok := a.(SessionRenamer)
	return r, ok && r != nil
}

// HistoryRelocator is an adapter that files conversations by folder and can
// move one to another, so a session that changes place takes its conversation
// with it. Adapters without it can't.
type HistoryRelocator interface {
	RelocateSession(fromCwd, toCwd, sessionID string) error
}

// AsHistoryRelocator returns the move surface when the adapter has one.
func AsHistoryRelocator(a Adapter) (HistoryRelocator, bool) {
	r, ok := a.(HistoryRelocator)
	return r, ok && r != nil
}
