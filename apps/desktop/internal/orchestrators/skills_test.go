package orchestrators

import (
	"strings"
	"testing"
)

func TestSkillMatchingAndReport(t *testing.T) {
	if MatchRequiredSkill([]string{"typescript"}, "web:typescript") != "typescript" {
		t.Fatal("tail match")
	}
	if MatchRequiredSkill([]string{"web:lint"}, "lint") != "web:lint" {
		t.Fatal("reverse tail match")
	}
	if MatchRequiredSkill([]string{"lint"}, "test") != "" {
		t.Fatal("no match")
	}
	if got := MissingSkills([]string{"a", "b:c"}, []string{"c"}); len(got) != 1 || got[0] != "a" {
		t.Fatalf("missing = %v", got)
	}
	rep := OutstandingSkillReport([]SeatSkills{{Label: "x (builder)", Required: []string{"lint"}}, {Label: "y", Required: []string{"a"}, Seen: []string{"a"}}})
	if !strings.Contains(rep, "x (builder): lint") || strings.Contains(rep, "- y") {
		t.Fatalf("report = %q", rep)
	}
	if OutstandingSkillReport(nil) != "" {
		t.Fatal("empty")
	}
	if SkillFromToolInput(map[string]any{"skill": "web:typescript"}, "") != "web:typescript" || SkillFromToolInput(nil, "/lint") != "lint" {
		t.Fatal("skill input")
	}
}

func TestHarness(t *testing.T) {
	if Harness(HarnessSkills{}, nil) != "" {
		t.Fatal("empty harness")
	}
	out := Harness(HarnessSkills{Project: []string{"deploy"}, Plugins: []string{"web:lint"}}, []string{"AGENTS.md", "docs/"})
	for _, want := range []string{"Skills in this repo: deploy", "web:lint", "AGENTS.md, docs/"} {
		if !strings.Contains(out, want) {
			t.Fatalf("missing %q in %q", want, out)
		}
	}
}
