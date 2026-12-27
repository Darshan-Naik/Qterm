package orchestrators

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"qterm/internal/agentpick"
)

func TestSeedRoles_EmptyUsesBuiltIns(t *testing.T) {
	got := SeedRoles(nil)
	if len(got) != len(BuiltInRoles()) {
		t.Fatalf("len=%d want %d", len(got), len(BuiltInRoles()))
	}
	if got[0].ID != LeadRoleID {
		t.Fatalf("lead: %+v", got[0])
	}
}

func TestSeedRoles_KeepsEditsAndAppendsMissing(t *testing.T) {
	stored := []RoleSpec{{
		ID: LeadRoleID, Name: LeadRoleName, Label: "Lead custom",
		SystemPrompt: "custom", Enabled: true, BuiltIn: true,
	}}
	got := SeedRoles(stored)
	if got[0].Label != "Lead custom" || got[0].SystemPrompt != "custom" {
		t.Fatalf("edit lost: %+v", got[0])
	}
	if len(got) < len(BuiltInRoles()) {
		t.Fatalf("missing built-ins: %d", len(got))
	}
}

func TestEnabledRoles_AlwaysIncludesLead(t *testing.T) {
	lib := BuiltInRoles()
	for i := range lib {
		lib[i].Enabled = false
	}
	got := EnabledRoles(lib)
	if len(got) != 1 || got[0].ID != LeadRoleID {
		t.Fatalf("got %+v", got)
	}
}

func TestFindRole(t *testing.T) {
	r, ok := FindRole(nil, "builder")
	if !ok || r.ID != "builtin-builder" {
		t.Fatalf("builder: ok=%v %+v", ok, r)
	}
}

func TestDeleteRoleRejectsBuiltInsAndRemovesCustom(t *testing.T) {
	stored := append(BuiltInRoles(), Role{
		ID:             "custom-security",
		Name:           "security",
		Label:          "Security",
		Description:    "Audits auth and crypto.",
		SystemPrompt:   "Check threat models.",
		Icon:           "shield",
		RequiredSkills: []string{"owasp", "threat-modeling"},
		Resources:      []string{"docs/security.md"},
		Writes:         false,
		BuiltIn:        false,
		Enabled:        true,
	})

	if _, err := DeleteRole(stored, "builtin-builder"); err == nil {
		t.Fatal("expected error deleting built-in role by id")
	}
	if _, err := DeleteRole(stored, LeadRoleID); err == nil {
		t.Fatal("expected error deleting lead role")
	}
	if _, err := DeleteRole(stored, "custom-nonexistent"); err == nil {
		t.Fatal("expected error deleting missing role")
	}

	next, err := DeleteRole(stored, "custom-security")
	if err != nil {
		t.Fatalf("DeleteRole custom: %v", err)
	}
	if _, ok := FindRole(next, "custom-security"); ok {
		t.Fatal("expected custom role to be removed")
	}
	if len(next) != len(BuiltInRoles()) {
		t.Fatalf("len=%d want %d", len(next), len(BuiltInRoles()))
	}
}

func TestRoleExtrasPersistence(t *testing.T) {
	dir := t.TempDir()
	extras := map[string]RoleExtra{
		"custom-sec": {
			Icon:           "shield",
			RequiredSkills: CleanStringList([]string{" owasp ", "owasp", "", "audit"}),
			Resources:      CleanStringList([]string{"docs/sec.md"}),
			Agents:         []agentpick.Pick{{AdapterID: "codex", Model: "big"}, {AdapterID: "claude"}},
		},
	}
	if err := SaveRoleExtras(dir, extras); err != nil {
		t.Fatalf("SaveRoleExtras: %v", err)
	}
	loaded := LoadRoleExtras(dir)
	roles := ApplyRoleExtras([]RoleSpec{{ID: "custom-sec", Name: "sec", Label: "Sec"}}, loaded)
	if roles[0].Icon != "shield" {
		t.Fatalf("icon=%q want shield", roles[0].Icon)
	}
	if len(roles[0].RequiredSkills) != 2 || roles[0].RequiredSkills[0] != "owasp" || roles[0].RequiredSkills[1] != "audit" {
		t.Fatalf("skills=%+v", roles[0].RequiredSkills)
	}
	if len(roles[0].Agents) != 2 || roles[0].Agents[0] != (agentpick.Pick{AdapterID: "codex", Model: "big"}) {
		t.Fatalf("agents=%+v", roles[0].Agents)
	}
	if len(roles[0].Resources) != 1 || roles[0].Resources[0] != "docs/sec.md" {
		t.Fatalf("resources=%+v", roles[0].Resources)
	}
}

func TestRoster(t *testing.T) {
	ids, err := Roster(nil, []string{"builder", "builtin-tester"}, []string{"builtin-tester"})
	if err != nil || strings.Join(ids, " ") != "builtin-lead builtin-builder" {
		t.Fatalf("%v %v", ids, err)
	}
	if ids, err := Roster(nil, nil, nil); err != nil || len(ids) != len(BuiltInRoles()) {
		t.Fatalf("all of them: %v %v", ids, err)
	}
	if _, err := Roster(nil, []string{"nope"}, nil); err == nil {
		t.Fatal("a lead with nobody to hire")
	}
}

func TestRoleExtrasFromBeforeTheRename(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, oldRoleExtrasFilename), []byte(`{"r1":{"icon":"wrench"}}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := LoadRoleExtras(dir); got["r1"].Icon != "wrench" {
		t.Fatalf("got %+v", got)
	}
	if err := SaveRoleExtras(dir, map[string]RoleExtra{"r2": {Icon: "eye"}}); err != nil {
		t.Fatal(err)
	}
	if got := LoadRoleExtras(dir); len(got) != 1 || got["r2"].Icon != "eye" {
		t.Fatalf("the saved ones win: %+v", got)
	}
}

func TestSeedRoles_UneditedBuiltInsFollowTheApp(t *testing.T) {
	const oldPrompt = `You are the tester. Verify the work does what was asked. Do not fix it.

Run the repo's own test and typecheck commands. Report what you ran, what passed, and what failed with the actual output.`
	const oldDescription = "Runs tests and typecheck; reports what passed. Cannot edit."
	stored := []RoleSpec{
		{ID: "builtin-tester", Name: "tester", Description: oldDescription, SystemPrompt: oldPrompt, BuiltIn: true},
		{ID: "builtin-builder", Name: "builder", Description: "Mine", SystemPrompt: "Build it my way.", BuiltIn: true, Enabled: true},
	}
	got := SeedRoles(stored)
	shipped, _ := FindRole(nil, "builtin-tester")
	if got[0].SystemPrompt != shipped.SystemPrompt || got[0].Description != shipped.Description || got[0].Enabled {
		t.Fatalf("an unedited role keeps its switch and takes the new text: %+v", got[0])
	}
	if got[1].SystemPrompt != "Build it my way." {
		t.Fatalf("an edited one is the user's: %+v", got[1])
	}
	for _, r := range BuiltInRoles() {
		if strings.Contains(r.Description+r.SystemPrompt, "—") {
			t.Errorf("%s has an em dash", r.ID)
		}
	}
}
