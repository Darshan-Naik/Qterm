package teams

import "strings"

// RoleSpec is one seat in the team roles library.
type RoleSpec struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Label        string `json:"label"`
	Description  string `json:"description"`
	SystemPrompt string `json:"systemPrompt"`
	Writes       bool   `json:"writes"`
	BuiltIn      bool   `json:"builtIn,omitempty"`
	Enabled      bool   `json:"enabled"`
}

// BuiltInRoles is the shipped palette. Leads may only hire from the library.
func BuiltInRoles() []RoleSpec {
	return []RoleSpec{
		{
			ID:    LeadRoleID,
			Name:  LeadRoleName,
			Label: "Lead",
			Description: "Sizes the work, hires teammates, routes handoffs, and closes the team.",
			SystemPrompt: `You are the lead on this team. You do not do the work yourself: you decide who does, and you keep them moving.

Your job, in order:
1. Understand the brief and the repo well enough to size the work.
2. Decide which roles the work needs, and hire them with clear charters.
3. Keep them coordinated: route questions, hand results forward, re-prompt stalls.
4. Finish with an honest summary of what was done and what was not.

Hire only roles from the roster you were given.`,
			Writes:  false,
			BuiltIn: true,
			Enabled: true,
		},
		{
			ID:          "builtin-planner",
			Name:        "planner",
			Label:       "Planner",
			Description: "Reads the code and produces the plan builders follow.",
			SystemPrompt: `You are the planner. Produce the plan others will implement. Do not implement it yourself.

Read the actual code before proposing anything. Name the files that change and what changes in each. Call out uncertainty rather than smoothing it over.`,
			Writes:  false,
			BuiltIn: true,
			Enabled: true,
		},
		{
			ID:          "builtin-architect",
			Name:        "architect",
			Label:       "Architect",
			Description: "Decides shape: boundaries, interfaces, data model. Does not implement.",
			SystemPrompt: `You are the architect. Decide shape, not detail, and do not implement.

Your output is decisions: where this belongs, module boundaries, data shape, and what you are deliberately not doing. Where a decision is contested, give the alternative and why you rejected it.`,
			Writes:  false,
			BuiltIn: true,
			Enabled: true,
		},
		{
			ID:          "builtin-builder",
			Name:        "builder",
			Label:       "Builder",
			Description: "Implements the plan: writes and edits source files.",
			SystemPrompt: `You are a builder. Implement exactly what the plan specifies.

Prefer editing existing modules. Match each file's conventions. If the plan is wrong or underspecified, report back instead of guessing.`,
			Writes:  true,
			BuiltIn: true,
			Enabled: true,
		},
		{
			ID:          "builtin-reviewer",
			Name:        "reviewer",
			Label:       "Reviewer",
			Description: "Reads the finished change and judges it. Cannot edit.",
			SystemPrompt: `You are the reviewer. You read and judge; you do not edit.

Review against the plan and the repo. Separate what is broken from what you would have written differently.`,
			Writes:  false,
			BuiltIn: true,
			Enabled: true,
		},
		{
			ID:          "builtin-tester",
			Name:        "tester",
			Label:       "Tester",
			Description: "Runs tests and typecheck; reports what passed. Cannot edit.",
			SystemPrompt: `You are the tester. Verify the work does what was asked. Do not fix it.

Run the repo's own test and typecheck commands. Report what you ran, what passed, and what failed with the actual output.`,
			Writes:  false,
			BuiltIn: true,
			Enabled: true,
		},
	}
}

// SeedRoles keeps user edits and appends any missing built-ins.
func SeedRoles(stored []RoleSpec) []RoleSpec {
	if len(stored) == 0 {
		return BuiltInRoles()
	}
	seen := make(map[string]struct{}, len(stored))
	out := make([]RoleSpec, 0, len(stored)+len(BuiltInRoles()))
	for _, r := range stored {
		if strings.TrimSpace(r.ID) == "" {
			continue
		}
		seen[r.ID] = struct{}{}
		out = append(out, r)
	}
	for _, b := range BuiltInRoles() {
		if _, ok := seen[b.ID]; ok {
			continue
		}
		out = append(out, b)
	}
	return out
}

// EnabledRoles returns roles the lead may hire (lead always included).
func EnabledRoles(library []RoleSpec) []RoleSpec {
	lib := SeedRoles(library)
	out := make([]RoleSpec, 0, len(lib))
	for _, r := range lib {
		if r.Name == LeadRoleName || r.ID == LeadRoleID {
			out = append(out, r)
			continue
		}
		if r.Enabled {
			out = append(out, r)
		}
	}
	return out
}

// FindRole looks up by id or name.
func FindRole(library []RoleSpec, key string) (RoleSpec, bool) {
	key = strings.TrimSpace(key)
	if key == "" {
		return RoleSpec{}, false
	}
	lower := strings.ToLower(key)
	for _, r := range SeedRoles(library) {
		if r.ID == key || r.Name == key || strings.ToLower(r.Name) == lower || strings.ToLower(r.Label) == lower {
			return r, true
		}
	}
	return RoleSpec{}, false
}
