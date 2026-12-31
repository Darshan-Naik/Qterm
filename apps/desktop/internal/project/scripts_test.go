package project

import (
	"path/filepath"
	"testing"

	"qterm/internal/config"
)

func TestCustomScripts(t *testing.T) {
	dir := t.TempDir()
	svc := NewService(config.NewTestStore(filepath.Join(dir, "config.json")))
	p, err := svc.Add(dir, "Demo")
	if err != nil {
		t.Fatal(err)
	}
	scripts := func() []config.CustomScript {
		got, _ := svc.Get(p.ID)
		return got.CustomScripts
	}

	if err := svc.SaveCustomScript(p.ID, config.CustomScript{Name: " dev ", Command: " make dev "}); err != nil {
		t.Fatal(err)
	}
	first := scripts()[0]
	if first.ID == "" || first.Name != "dev" || first.Command != "make dev" {
		t.Fatalf("saved %+v", first)
	}
	if svc.SaveCustomScript(p.ID, config.CustomScript{Name: "dev", Command: "x"}) == nil {
		t.Fatal("two scripts share a name")
	}
	if svc.SaveCustomScript(p.ID, config.CustomScript{Name: "empty", Command: " "}) == nil {
		t.Fatal("a script without a command was saved")
	}
	if svc.SaveCustomScript("gone", config.CustomScript{Name: "a", Command: "b"}) == nil {
		t.Fatal("saved in a project that isn't there")
	}

	first.Name = "serve"
	if err := svc.SaveCustomScript(p.ID, first); err != nil {
		t.Fatal(err)
	}
	if got := scripts(); len(got) != 1 || got[0].Name != "serve" {
		t.Fatalf("edited %+v", got)
	}
	if err := svc.RemoveCustomScript(p.ID, first.ID); err != nil || len(scripts()) != 0 {
		t.Fatalf("removed: %v %+v", err, scripts())
	}
}
