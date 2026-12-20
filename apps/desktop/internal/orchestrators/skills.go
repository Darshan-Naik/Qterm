package orchestrators

import "strings"

// Required skills: a role names skills its members must invoke, the prompt
// says so, and what the agent is seen using is matched against it. A gap
// holds team_finish until the lead deals with it.

// skillMatches matches loosely: a role may name `typescript` while the agent
// reports `web:typescript`, or the other way round.
func skillMatches(required, seen string) bool {
	a := strings.ToLower(strings.TrimSpace(required))
	b := strings.ToLower(strings.TrimSpace(seen))
	if a == "" || b == "" {
		return false
	}
	if a == b {
		return true
	}
	tail := func(v string) string { return v[strings.LastIndex(v, ":")+1:] }
	return tail(a) == tail(b)
}

// MatchRequiredSkill returns the entry of required that seen satisfies, or "".
func MatchRequiredSkill(required []string, seen string) string {
	for _, r := range required {
		if skillMatches(r, seen) {
			return r
		}
	}
	return ""
}

// MissingSkills is required minus what was seen.
func MissingSkills(required, seen []string) []string {
	var out []string
	for _, r := range required {
		found := false
		for _, s := range seen {
			if skillMatches(r, s) {
				found = true
				break
			}
		}
		if !found {
			out = append(out, r)
		}
	}
	return out
}

// SeatSkills is one member's obligation and what it met.
type SeatSkills struct {
	Label    string
	Required []string
	Seen     []string
}

// OutstandingSkillReport lists every member still owing a skill, for the
// lead to act on, or "". Released members count: release doesn't retire an
// obligation the member never met.
func OutstandingSkillReport(seats []SeatSkills) string {
	var gaps []string
	for _, s := range seats {
		if missing := MissingSkills(s.Required, s.Seen); len(missing) > 0 {
			gaps = append(gaps, "- "+s.Label+": "+strings.Join(missing, ", "))
		}
	}
	if len(gaps) == 0 {
		return ""
	}
	return "These members have not invoked skills their role requires:\n" + strings.Join(gaps, "\n")
}

// SkillFromToolInput reads the skill a Skill tool call invoked.
func SkillFromToolInput(input any, summary string) string {
	if m, ok := input.(map[string]any); ok {
		for _, k := range []string{"skill", "command", "name"} {
			if s, ok := m[k].(string); ok && strings.TrimSpace(s) != "" {
				return strings.TrimPrefix(strings.TrimSpace(s), "/")
			}
		}
	}
	return strings.TrimPrefix(strings.TrimSpace(summary), "/")
}
