package main

import (
	"qterm/internal/dictation"
)

func (a *App) startDictation() {
	a.dictation = dictation.New()
	a.dictation.SetOnEvent(func(ev dictation.Event) {
		a.emit("dictation:event", ev)
	})
}

func (a *App) stopDictation() {
	if a.dictation != nil {
		a.dictation.Stop()
	}
}

// GetDictationStatus reports whether dictation can run and current grants.
func (a *App) GetDictationStatus() dictation.Status {
	if a.dictation == nil {
		return dictation.Status{Available: false, Microphone: "not-asked", Speech: "not-asked"}
	}
	return a.dictation.Status()
}

// RequestDictationAccess prompts for microphone / speech recognition when unset.
func (a *App) RequestDictationAccess() dictation.Status {
	if a.dictation == nil {
		a.startDictation()
	}
	return a.dictation.RequestAccess()
}

// StartDictation begins listening; partial and final transcripts arrive as events.
func (a *App) StartDictation() dictation.StartResult {
	if a.dictation == nil {
		a.startDictation()
	}
	return a.dictation.Start()
}

// StopDictation ends listening; the finished transcript arrives as a final event.
func (a *App) StopDictation() {
	if a.dictation == nil {
		return
	}
	a.dictation.StopListening()
}

// DictationAvailable reports whether a helper binary is present.
func (a *App) DictationAvailable() bool {
	if a.dictation == nil {
		return false
	}
	return a.dictation.Available()
}
