package browser

import (
	"testing"
	"time"
)

func TestSitePermissions(t *testing.T) {
	const site = "https://meet.example.com"
	dir := t.TempDir()
	var asked []PermissionRequest
	open := func() *Permissions {
		p := NewPermissions(dir)
		p.Ask = func(r PermissionRequest) { asked = append(asked, r) }
		return p
	}
	p := open()
	answers := []bool{}
	settle := func(allow bool) { answers = append(answers, allow) }
	both := []SitePermission{PermissionCamera, PermissionMicrophone}

	p.Request("t1", "", both, settle)
	if len(asked) != 0 || len(answers) != 1 || answers[0] {
		t.Fatal("a page with no site can't ask")
	}

	p.Request("t1", site, both, settle)
	p.Answer(asked[0].ID, true, false)
	p.Answer(asked[0].ID, false, false)
	if len(answers) != 2 || !answers[1] || p.Has(site) {
		t.Fatalf("allowed this time only, once: %v", answers)
	}

	p.Request("t1", site, []SitePermission{PermissionMicrophone}, settle)
	p.Answer(asked[1].ID, true, true)
	p = open()
	p.Request("t1", site, []SitePermission{PermissionMicrophone}, settle)
	if len(asked) != 2 || !answers[len(answers)-1] || !p.Has(site) {
		t.Fatal("a kept answer outlives the app and isn't asked again")
	}
	p.Request("t1", site, both, settle)
	if len(asked) != 3 {
		t.Fatal("the camera is a new question")
	}
	p.Forget("t2")
	n := len(answers)
	p.Forget("t1")
	if len(answers) != n+1 || answers[n] {
		t.Fatal("a closed tab is refused")
	}

	p.Reset(site)
	p.Request("t1", site, []SitePermission{PermissionMicrophone}, settle)
	if len(asked) != 4 {
		t.Fatal("asks again after a reset")
	}
	p.Answer(asked[3].ID, false, true)
	p.Request("t1", site, both, settle)
	if len(asked) != 4 || answers[len(answers)-1] {
		t.Fatal("a blocked site is refused without asking")
	}
}

func TestPermissionLapses(t *testing.T) {
	p := NewPermissions(t.TempDir())
	p.wait = 10 * time.Millisecond
	p.Ask = func(PermissionRequest) {}
	got := make(chan bool, 1)
	p.Request("t", "https://a.b", []SitePermission{PermissionCamera}, func(allow bool) { got <- allow })
	select {
	case allow := <-got:
		if allow {
			t.Fatal("silence is no")
		}
	case <-time.After(time.Second):
		t.Fatal("never settled")
	}
}
