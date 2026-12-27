package deeplink

import (
	"net/url"
	"path/filepath"
	"testing"
)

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

func TestParseOrchestratorAndSchedule(t *testing.T) {
	a, ok := Parse("qterm://orchestrator/t1")
	if !ok || a.Kind != "orchestrator" || a.Target != "t1" {
		t.Fatalf("orchestrator %+v ok=%v", a, ok)
	}
	for _, link := range []string{"qterm://schedule/a1", "qterm://automation?id=a1"} {
		a, ok = Parse(link)
		if !ok || a.Kind != "schedule" || a.Target != "a1" {
			t.Fatalf("%s %+v ok=%v", link, a, ok)
		}
	}
	if _, ok := Parse("qterm://orchestrator/"); ok {
		t.Fatal("orchestrator without id must be refused")
	}
}

func TestParseRejectsOtherSchemes(t *testing.T) {
	if _, ok := Parse("https://example.com/session/x"); ok {
		t.Fatal("expected reject")
	}
}

func TestParseExtensionLinks(t *testing.T) {
	a, ok := Parse("qterm://extension/agent-activity")
	if !ok || a.Kind != "extension" || a.Extension != "agent-activity" {
		t.Fatalf("got %+v %v", a, ok)
	}
	a, ok = Parse("qterm://extension/install?url=https%3A%2F%2Fgithub.com%2Fa%2Fb")
	if !ok || a.Kind != "extension-install" || a.URL != "https://github.com/a/b" {
		t.Fatalf("got %+v %v", a, ok)
	}
	if _, ok := Parse("qterm://extension/install?url=http%3A%2F%2Fx"); ok {
		t.Fatal("plain http install links must be refused")
	}
}

func TestParseOpenAndNew(t *testing.T) {
	a, ok := Parse("qterm://open?path=/tmp/proj")
	if !ok || a.Kind != "open" || a.Path != "/tmp/proj" {
		t.Fatalf("open %+v %v", a, ok)
	}
	if _, ok := Parse("qterm://open?path=relative/dir"); ok {
		t.Fatal("relative path must be refused")
	}
	a, ok = Parse("qterm://new?path=~/code&prompt=hi%20there&agent=codex")
	if !ok || a.Kind != "new" || a.Prompt != "hi there" || a.Agent != "codex" || !filepath.IsAbs(a.Path) {
		t.Fatalf("new %+v %v", a, ok)
	}
	if _, ok := Parse("qterm://new?prompt=x"); ok {
		t.Fatal("new without path must be refused")
	}
}

func TestRegisterRoute(t *testing.T) {
	Register("thing", func(_ *url.URL, parts []string) (Action, bool) {
		return Action{Kind: "thing", Target: first(parts)}, len(parts) > 0
	})
	a, ok := Parse("qterm://thing/abc")
	if !ok || a.Kind != "thing" || a.Target != "abc" {
		t.Fatalf("got %+v", a)
	}
	if a, ok := Parse("qterm:/session/s9"); !ok || a.SessionID != "s9" {
		t.Fatalf("path form %+v", a)
	}
}
