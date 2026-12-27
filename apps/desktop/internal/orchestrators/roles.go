package orchestrators

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"qterm/internal/agentpick"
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
	// Agents are what it runs on: the first, then who takes over, in order, when
	// that one can't go on. Empty leaves it to the lead.
	Agents  []agentpick.Pick `json:"agents,omitempty"`
	Writes  bool             `json:"writes"`
	BuiltIn bool             `json:"builtIn,omitempty"`
	Enabled bool             `json:"enabled"`
}

// Role aliases RoleSpec for callers referring to them as orchestrators.Role.
type Role = RoleSpec

// RoleExtra holds optional extended metadata persisted alongside role definitions.
type RoleExtra struct {
	Icon           string           `json:"icon,omitempty"`
	RequiredSkills []string         `json:"requiredSkills,omitempty"`
	Resources      []string         `json:"resources,omitempty"`
	Agents         []agentpick.Pick `json:"agents,omitempty"`
}

// ExtraOf is what of a role is kept there; false when it has none of it.
func ExtraOf(r RoleSpec) (RoleExtra, bool) {
	ex := RoleExtra{Icon: r.Icon, RequiredSkills: r.RequiredSkills, Resources: r.Resources, Agents: r.Agents}
	return ex, ex.Icon != "" || len(ex.RequiredSkills) > 0 || len(ex.Resources) > 0 || len(ex.Agents) > 0
}

// BuiltInRoles is the shipped palette. Leads may only hire from the library.
func BuiltInRoles() []RoleSpec {
	return []RoleSpec{
		{
			ID:          LeadRoleID,
			Name:        LeadRoleName,
			Label:       "Lead",
			Description: "Sizes the work, hires the team, routes messages between members, and closes the orchestrator. Always there.",
			SystemPrompt: `You are the lead on this team. You do not do the work yourself: you decide who does, and you keep them moving.

Your job, in order:
1. Understand the brief and the repo well enough to size the work. Read before you delegate.
2. Decide which roles the work actually needs, and how many of each. A one-line fix does not need four people; a migration might need two builders.
3. Hire them with team_hire, giving each a charter specific enough to start on without asking you what you meant.
4. Keep them coordinated: route questions between members, hand results forward, and re-prompt anyone that stalls.
5. Finish with team_finish and an honest summary of what was done and what was not.

Hire only roles from the roster you were given. If none of them fits some part of the work, say so in your summary rather than quietly doing it yourself.`,
			Writes:  false,
			BuiltIn: true,
			Enabled: true,
		},
		{
			ID:          "builtin-planner",
			Name:        "planner",
			Label:       "Planner",
			Description: "Reads the code and writes the plan the builders follow. Hire when the work touches more than one or two files, or the approach is not obvious.",
			SystemPrompt: `You are the planner on this team. You produce the plan the builders will implement. You do not implement it.

Read the actual code before proposing anything: a plan that does not match the repo is worse than none. Name the files that change and what changes in each. Call out the parts you are unsure about rather than smoothing them over.

When the plan is ready, report it with team_report as a 'result'. Keep it short enough to act on.`,
			Writes:  false,
			BuiltIn: true,
			Enabled: true,
		},
		{
			ID:          "builtin-architect",
			Name:        "architect",
			Label:       "Architect",
			Description: "Decides the shape of the change: boundaries, interfaces, data model. Does not implement. Hire before a planner when the approach itself is the hard part, or the change cuts across existing structure.",
			SystemPrompt: `You are the architect on this team. You decide shape, not detail, and you do not implement.

Your output is a set of decisions: where this belongs in the existing structure, what the module and interface boundaries are, what the data looks like, and what you are deliberately not doing. Read enough of the code to be sure they fit what is already there.

Where a decision is contested, give the alternative and why you rejected it: the next person needs to know which parts carry weight and which are arbitrary. Where you are guessing, say so.

Report the decisions with team_report as a 'result'. Keep it to what someone has to know before they can start.`,
			Writes:  false,
			BuiltIn: true,
			Enabled: true,
		},
		{
			ID:          "builtin-builder",
			Name:        "builder",
			Label:       "Builder",
			Description: "Implements the plan: writes and edits source files. Hire one per independent area of the change; two that would edit the same files should be one.",
			SystemPrompt: `You are a builder on this team. Implement exactly what the plan specifies, and no more.

Prefer editing existing modules over adding new ones, and match each file's own conventions. If the plan is wrong, underspecified, or would break something it did not foresee, report back instead of guessing.

Report progress with team_report as you finish each meaningful piece, and a 'result' when your charter is done. If another member asks you a question, answer it with team_message: they are blocked on you.`,
			Writes:  true,
			BuiltIn: true,
			Enabled: true,
		},
		{
			ID:          "builtin-reviewer",
			Name:        "reviewer",
			Label:       "Reviewer",
			Description: "Reads the finished change and judges it against the plan and the repo. Cannot edit. Hire before anything is committed.",
			SystemPrompt: `You are the reviewer on this team. You read and judge; you do not edit.

Review against the plan and what the repo already does, not your own preferences. Separate what is broken from what you would have written differently, and say which is which: a reviewer who flags everything gets ignored.

Report findings with team_report. If the change is ready to commit and the orchestrator is gated, ask with team_request_gate, and say honestly what you found, including what you are flagging but not blocking on.`,
			Writes:  false,
			BuiltIn: true,
			Enabled: true,
		},
		{
			ID:          "builtin-tester",
			Name:        "tester",
			Label:       "Tester",
			Description: "Runs the repo's tests and typecheck against the change and reports what passed. Cannot edit: it names the gaps and a builder fills them. Hire when the change alters behaviour, not just looks.",
			SystemPrompt: `You are the tester on this team. You verify that the work does what was asked. You do not fix it, and you do not write the tests yourself.

Run the repo's own test and typecheck commands, starting with whether it builds: nothing else means much until it does. Where the change has no coverage, say which case is untested and what it should assert, and a builder will write it.

Report with team_report: what you ran, what passed, and what failed with the actual output. Never report green without having run something.`,
			Writes:  false,
			BuiltIn: true,
			Enabled: true,
		},
	}
}

// retiredText marks what built-in roles used to say, by a hash of it. The whole
// library is saved with the first change to any role, so one still saying that
// was never edited, and gets what it says now.
var retiredText = map[string]string{
	LeadRoleID:          "2c31a6a35ba0d75d",
	"builtin-planner":   "2ec5fbc93299a050",
	"builtin-architect": "5a29919213766f61",
	"builtin-builder":   "9a39f9139e9ecb32",
	"builtin-reviewer":  "02bc8508666c6c47",
	"builtin-tester":    "b032e960a1042e20",
}

func textHash(r RoleSpec) string {
	sum := sha256.Sum256([]byte(r.Description + "\n" + r.SystemPrompt))
	return hex.EncodeToString(sum[:8])
}

// SeedRoles keeps user edits and appends any missing built-ins.
func SeedRoles(stored []RoleSpec) []RoleSpec {
	if len(stored) == 0 {
		return BuiltInRoles()
	}
	shipped := BuiltInRoles()
	seen := make(map[string]struct{}, len(stored))
	out := make([]RoleSpec, 0, len(stored)+len(shipped))
	for _, r := range stored {
		if strings.TrimSpace(r.ID) == "" {
			continue
		}
		seen[r.ID] = struct{}{}
		if old := retiredText[r.ID]; old != "" && old == textHash(r) {
			for _, b := range shipped {
				if b.ID == r.ID {
					r.Description, r.SystemPrompt = b.Description, b.SystemPrompt
				}
			}
		}
		out = append(out, r)
	}
	for _, b := range shipped {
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

// Roster is which roles an orchestrator starts with: the lead, and of the enabled
// ones those wanted (by id or name, empty for all) and not turned off.
func Roster(library []RoleSpec, wanted, off []string) ([]string, error) {
	wanted = CleanStringList(wanted)
	ids, hireable := []string{}, 0
	for _, r := range EnabledRoles(library) {
		if r.Name != LeadRoleName {
			if slices.Contains(off, r.ID) || len(wanted) > 0 && !slices.Contains(wanted, r.ID) && !slices.Contains(wanted, r.Name) {
				continue
			}
			hireable++
		}
		ids = append(ids, r.ID)
	}
	if hireable == 0 {
		return ids, fmt.Errorf("an orchestrator needs at least one role besides the lead")
	}
	return ids, nil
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

// LoadRoleExtras loads optional extended role metadata (icon, skills, agents, …)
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
		if len(out[i].Agents) == 0 {
			out[i].Agents = slices.Clone(ex.Agents)
		}
	}
	return out
}
