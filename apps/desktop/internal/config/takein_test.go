package config

import (
	"fmt"
	"testing"
)

func TestTakeIn(t *testing.T) {
	cfg := AppConfig{
		Projects: []ProjectMeta{{ID: "mine", Name: "API", Path: "/w/api"}},
		Sessions: []SessionMeta{{ID: "s0", ProjectID: "mine"}},
	}
	from := AppConfig{
		Projects: []ProjectMeta{{ID: "theirs", Name: "api", Path: "/w/api/"}, {ID: "web", Path: "/w/web", GroupID: "g"}},
		Sessions: []SessionMeta{{ID: "s0", ProjectID: "web"}, {ID: "s1", ProjectID: "theirs"}, {ID: "s2", ProjectID: "web"}, {ID: "s3", ProjectID: "home"}},
	}
	before := cfg
	added := TakeIn(&cfg, from)
	got := ""
	for _, s := range added {
		got += s.ID + "@" + s.ProjectID + " "
	}
	if got != "s1@mine s2@web s3@home " {
		t.Errorf("added %s", got)
	}
	if len(cfg.Projects) != 2 || cfg.Projects[0].Name != "API" || cfg.Projects[1].GroupID != "" {
		t.Errorf("projects = %+v", cfg.Projects)
	}
	if len(before.Projects) != 1 || len(before.Sessions) != 1 {
		t.Error("wrote over what others read")
	}
	if again := TakeIn(&cfg, from); len(again) != 0 || len(cfg.Projects) != 2 {
		t.Errorf("taken in twice: %s", fmt.Sprint(again))
	}
}
