package teams

import "testing"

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
