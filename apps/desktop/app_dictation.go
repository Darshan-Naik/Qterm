package main

import (
	"qterm/internal/dictation"
	"qterm/internal/sysperm"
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

func noteDictationGrants(st dictation.Status) {
	if !st.Supported {
		return
	}
	sysperm.NoteTCCGrant(sysperm.TCCMicrophone, st.Microphone == "granted")
	sysperm.NoteTCCGrant(sysperm.TCCSpeechRecognition, st.Speech == "granted")
}

func resetDeniedDictationTCC(st dictation.Status) {
	if !st.Supported {
		return
	}
	if st.Speech == "denied" {
		_ = sysperm.ResetTCC(sysperm.TCCSpeechRecognition)
	}
	if st.Microphone == "denied" {
		_ = sysperm.ResetTCC(sysperm.TCCMicrophone)
	}
}

// GetDictationStatus reports whether dictation can run and current grants.
func (a *App) GetDictationStatus() dictation.Status {
	if a.dictation == nil {
		return dictation.Status{Available: false, Microphone: "not-asked", Speech: "not-asked"}
	}
	st := a.dictation.Status()
	noteDictationGrants(st)
	return st
}

// RequestDictationAccess prompts for microphone / speech recognition when
// unset. Once refused, macOS won't ask again: its settings pane opens instead.
func (a *App) RequestDictationAccess() dictation.Status {
	if a.dictation == nil {
		a.startDictation()
	}
	resetDeniedDictationTCC(a.dictation.Status())
	// Cleared, macOS asks in its own dialog, and its answer is the user's: they
	// aren't sent to System Settings after it as well.
	before := a.dictation.Status()
	st := a.dictation.RequestAccess()
	noteDictationGrants(st)
	switch {
	case !st.Supported:
	case before.Speech == "denied":
		sysperm.OpenPane(sysperm.TCCSpeechRecognition)
	case before.Microphone == "denied":
		sysperm.OpenPane(sysperm.TCCMicrophone)
	}
	return st
}

// StartDictation begins listening; partial and final transcripts arrive as events.
func (a *App) StartDictation() dictation.StartResult {
	if a.dictation == nil {
		a.startDictation()
	}
	res := a.dictation.Start()
	if res.Status != nil {
		noteDictationGrants(*res.Status)
	}
	return res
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
