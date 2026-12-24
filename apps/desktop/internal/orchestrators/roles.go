package orchestrators

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// RoleSpec is one seat in the team roles library.
type RoleSpec struct {
	ID             string   `json:"id"`
	Name           string   `json:"name"`
	Label          string   `json:"label"`
	Description    string   `json:"description"`
	SystemPrompt   string   `json:"systemPrompt"`
	Icon           string   `json:"icon,omitempty"`
	RequiredSkills []string `json:"requiredSkills,omitempty"`
	Resources      []string `json:"resources,omitempty"`
	Writes         bool     `json:"writes"`
	BuiltIn        bool     `json:"builtIn,omitempty"`
	Enabled        bool     `json:"enabled"`
}

// Role aliases RoleSpec for callers referring to them as orchestrators.Role.
type Role = RoleSpec

// RoleExtra holds optional extended metadata persisted alongside role definitions.
type RoleExtra struct {
	Icon           string   `json:"icon,omitempty"`
	RequiredSkills []string `json:"requiredSkills,omitempty"`
	Resources      []string `json:"resources,omitempty"`
}

// BuiltInRoles is the shipped palette. Leads may only hire from the library.
func BuiltInRoles() []RoleSpec {
	return []RoleSpec{
		{
			ID:          LeadRoleID,
			Name:        LeadRoleName,
			Label:       "Lead",
			Description: "Sizes the work, hires teammates, routes handoffs, and closes the orchestrator.",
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

// IsBuiltInRoleID reports whether id matches a shipped built-in role.
func IsBuiltInRoleID(id string) bool {
	id = strings.TrimSpace(id)
	if id == "" {
		return false
	}
	lower := strings.ToLower(id)
	for _, b := range BuiltInRoles() {
		if b.ID == id || strings.ToLower(b.Name) == lower {
			return true
		}
	}
	return false
}

// CleanStringList trims entries, drops blanks, and removes duplicates while
// preserving order.
func CleanStringList(in []string) []string {
	if len(in) == 0 {
		return nil
	}
	seen := make(map[string]struct{}, len(in))
	out := make([]string, 0, len(in))
	for _, s := range in {
		s = strings.TrimSpace(s)
		if s == "" {
			continue
		}
		if _, dup := seen[s]; dup {
			continue
		}
		seen[s] = struct{}{}
		out = append(out, s)
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// DeleteRole removes a custom role from stored, refusing built-in roles.
func DeleteRole(stored []RoleSpec, id string) ([]RoleSpec, error) {
	id = strings.TrimSpace(id)
	if id == "" {
		return stored, fmt.Errorf("role id is required")
	}
	if IsBuiltInRoleID(id) {
		return stored, fmt.Errorf("built-in roles cannot be deleted")
	}
	lib := SeedRoles(stored)
	out := make([]RoleSpec, 0, len(lib))
	removed := false
	for _, r := range lib {
		if r.ID == id {
			if r.BuiltIn {
				return stored, fmt.Errorf("built-in roles cannot be deleted")
			}
			removed = true
			continue
		}
		out = append(out, r)
	}
	if !removed {
		return stored, fmt.Errorf("role not found")
	}
	return out, nil
}

const (
	roleExtrasFilename = "orchestrator-roles-extra.json"
	// oldRoleExtrasFilename is from when orchestrators were called teams.
	oldRoleExtrasFilename = "team-roles-extra.json"
)

// LoadRoleExtras loads optional extended role metadata (icon, skills, resources)
// stored under dataDir.
func LoadRoleExtras(dataDir string) map[string]RoleExtra {
	out := map[string]RoleExtra{}
	if strings.TrimSpace(dataDir) == "" {
		return out
	}
	raw, err := os.ReadFile(filepath.Join(dataDir, roleExtrasFilename))
	if os.IsNotExist(err) {
		raw, err = os.ReadFile(filepath.Join(dataDir, oldRoleExtrasFilename))
	}
	if err != nil {
		return out
	}
	_ = json.Unmarshal(raw, &out)
	if out == nil {
		return map[string]RoleExtra{}
	}
	return out
}

// SaveRoleExtras persists extended role metadata atomically under dataDir.
func SaveRoleExtras(dataDir string, extras map[string]RoleExtra) error {
	if strings.TrimSpace(dataDir) == "" {
		return nil
	}
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		return err
	}
	if extras == nil {
		extras = map[string]RoleExtra{}
	}
	data, err := json.MarshalIndent(extras, "", "  ")
	if err != nil {
		return err
	}
	dst := filepath.Join(dataDir, roleExtrasFilename)
	tmp := dst + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, dst)
}

// ApplyRoleExtras merges persisted RoleExtra fields onto roles by ID.
func ApplyRoleExtras(roles []RoleSpec, extras map[string]RoleExtra) []RoleSpec {
	if len(roles) == 0 || len(extras) == 0 {
		return roles
	}
	out := make([]RoleSpec, len(roles))
	copy(out, roles)
	for i := range out {
		ex, ok := extras[out[i].ID]
		if !ok {
			continue
		}
		if out[i].Icon == "" {
			out[i].Icon = ex.Icon
		}
		if len(out[i].RequiredSkills) == 0 && len(ex.RequiredSkills) > 0 {
			out[i].RequiredSkills = append([]string(nil), ex.RequiredSkills...)
		}
		if len(out[i].Resources) == 0 && len(ex.Resources) > 0 {
			out[i].Resources = append([]string(nil), ex.Resources...)
		}
	}
	return out
}
