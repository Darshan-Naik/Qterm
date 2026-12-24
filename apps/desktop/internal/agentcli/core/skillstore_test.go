package core

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSkillStore(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	project := filepath.Join(home, "repo")
	skill := "---\nname: Deploy\ndescription: ships\n---\n"
	writeTestFile(t, filepath.Join(home, ".tool/skills/deploy/SKILL.md"), skill)
	writeTestFile(t, filepath.Join(project, ".tool/skills/local/SKILL.md"), skill)
	writeTestFile(t, filepath.Join(project, ".agents/skills/shared/SKILL.md"), skill)
	writeTestFile(t, filepath.Join(project, "src/skills/not-one/SKILL.md"), skill)
	s := SkillStore{GlobalDirs: []string{"~/.tool/skills"}, ProjectDirs: []string{".tool/skills"}}

	if got := s.List(); len(got) != 1 || got[0].ID != "deploy" || got[0].Description != "ships" {
		t.Fatalf("%+v", got)
	}
	local := s.ListProject(project)
	if len(local) != 2 {
		t.Fatalf("%+v", local)
	}
	for _, bad := range []string{"", "..", "../deploy", "gone", "project:" + filepath.Join(project, "src/skills/not-one")} {
		if s.Delete(bad) == nil {
			t.Errorf("deleted %q", bad)
		}
	}
	for _, id := range []string{"deploy", local[0].ID, local[1].ID} {
		if err := s.Delete(id); err != nil {
			t.Fatalf("%s: %v", id, err)
		}
	}
	if len(s.List())+len(s.ListProject(project)) != 0 {
		t.Fatal("skills left behind")
	}
	if entries, _ := os.ReadDir(filepath.Join(home, ".Trash")); len(entries) != 3 {
		t.Fatalf("trash has %d", len(entries))
	}
}
