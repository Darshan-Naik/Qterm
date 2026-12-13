//go:build darwin

package sysperm

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestTCCGrantsVersionChangeDetectionAndReset(t *testing.T) {
	dir := t.TempDir()
	var resets []string

	s := &tccStore{
		bundleIDFn: func() string { return "com.darshannaik.qterm" },
		resetFn: func(service TCCService, bundleID string) error {
			resets = append(resets, string(service)+":"+bundleID)
			return nil
		},
	}

	// Version 1.0.0: user grants Accessibility, Microphone, and SpeechRecognition.
	s.configure(dir, "1.0.0")
	s.note(TCCAccessibility, true)
	s.note(TCCMicrophone, true)
	s.note(TCCSpeechRecognition, true)

	// Verify persistence in tcc-grants.json.
	data, err := os.ReadFile(filepath.Join(dir, tccGrantsFilename))
	if err != nil {
		t.Fatalf("expected tcc-grants.json: %v", err)
	}
	var persisted map[string]string
	if err := json.Unmarshal(data, &persisted); err != nil {
		t.Fatalf("unmarshal tcc-grants.json: %v", err)
	}
	if persisted["Accessibility"] != "1.0.0" || persisted["Microphone"] != "1.0.0" || persisted["SpeechRecognition"] != "1.0.0" {
		t.Fatalf("unexpected persisted map: %+v", persisted)
	}

	// Same version: user explicitly revokes Microphone -> forgotten, should NOT be reset later.
	s.note(TCCMicrophone, false)

	// Same version: ClearStale does nothing because recorded versions match current version.
	s.clearStale(func(TCCService) bool { return false })
	if len(resets) != 0 {
		t.Fatalf("expected no resets on same version, got %v", resets)
	}

	// Upgrade to version 1.1.0:
	// - Accessibility is now denied (ad-hoc signature changed) -> must reset & forget.
	// - SpeechRecognition is still granted -> must update version to 1.1.0, NO reset.
	// - Microphone was revoked by user on 1.0.0 -> NOT tracked, NO reset.
	s.configure(dir, "1.1.0")
	s.clearStale(func(svc TCCService) bool {
		return svc == TCCSpeechRecognition
	})

	if len(resets) != 1 || resets[0] != "Accessibility:com.darshannaik.qterm" {
		t.Fatalf("expected only Accessibility reset, got %v", resets)
	}

	// Reload from disk to confirm Accessibility was deleted and SpeechRecognition updated to 1.1.0.
	data, err = os.ReadFile(filepath.Join(dir, tccGrantsFilename))
	if err != nil {
		t.Fatal(err)
	}
	persisted = map[string]string{}
	if err := json.Unmarshal(data, &persisted); err != nil {
		t.Fatal(err)
	}
	if _, exists := persisted["Accessibility"]; exists {
		t.Fatalf("expected Accessibility removed after reset: %+v", persisted)
	}
	if persisted["SpeechRecognition"] != "1.1.0" {
		t.Fatalf("expected SpeechRecognition bumped to 1.1.0: %+v", persisted)
	}
	if _, exists := persisted["Microphone"]; exists {
		t.Fatalf("expected revoked Microphone to stay absent: %+v", persisted)
	}
}

func TestIDToTCCServiceMapping(t *testing.T) {
	cases := map[ID]TCCService{
		Accessibility:   TCCAccessibility,
		ScreenRecording: TCCScreenCapture,
		Microphone:      TCCMicrophone,
		Camera:          TCCCamera,
	}
	for id, want := range cases {
		if got := id.TCCService(); got != want {
			t.Errorf("ID(%q).TCCService() = %q, want %q", id, got, want)
		}
	}
}
