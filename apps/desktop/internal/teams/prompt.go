package teams

import "strings"

// MemberInstructions is the standing brief for a seat on a team: its role's
// prompt plus what team it is on and what the team is for.
func MemberInstructions(role RoleSpec, teamTitle, brief string, lead bool) string {
	var b strings.Builder
	label := strings.TrimSpace(role.Label)
	if label == "" {
		label = strings.TrimSpace(role.Name)
	}
	if label == "" {
		label = "member"
	}
	b.WriteString("# " + label + " on the team \"" + strings.TrimSpace(teamTitle) + "\"\n\n")
	if p := strings.TrimSpace(role.SystemPrompt); p != "" {
		b.WriteString(p + "\n\n")
	}
	if br := strings.TrimSpace(brief); br != "" {
		b.WriteString("## The team's brief\n" + br + "\n\n")
	}
	if lead {
		b.WriteString("The user works through you. Use team_roster, team_hire, team_message and team_finish to run the team.")
	} else {
		b.WriteString("You report to the team's lead. A message with no team frame is from the user: pass it on to the lead when it matters to the team.")
	}
	return b.String()
}
