package deeplink

import "testing"

func TestParseSession(t *testing.T) {
	a, ok := Parse("qterm://session/abc-123")
	if !ok || a.Kind != "session" || a.SessionID != "abc-123" {
		t.Fatalf("got %+v ok=%v", a, ok)
	}
}

func TestParseProject(t *testing.T) {
	a, ok := Parse("qterm://project/p1")
	if !ok || a.Kind != "project" || a.ProjectID != "p1" {
		t.Fatalf("got %+v ok=%v", a, ok)
	}
}

func TestParsePanel(t *testing.T) {
	a, ok := Parse("qterm://panel/review?projectId=p1")
	if !ok || a.Kind != "panel" || a.Panel != "review" || a.ProjectID != "p1" {
		t.Fatalf("got %+v ok=%v", a, ok)
	}
}

func TestParseRejectsOtherSchemes(t *testing.T) {
	if _, ok := Parse("https://example.com/session/x"); ok {
		t.Fatal("expected reject")
	}
}
