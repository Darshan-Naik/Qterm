package teams

import "strings"

const teamMessageClosing = "(From a teammate, not the user.)"

// MemberInstructions is the standing brief for a seat on a team: its role's
// prompt plus what team it is on and what the team is for.
func MemberInstructions(role RoleSpec, teamTitle, brief string, lead bool) string {
	return MemberInstructionsDetailed(role, teamTitle, brief, "", lead, nil)
}

// MemberInstructionsDetailed builds the standing brief with optional member
// charter and (for leads) the available role roster.
func MemberInstructionsDetailed(role RoleSpec, teamTitle, brief, charter string, lead bool, roster []RoleSpec) string {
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
	if ch := strings.TrimSpace(charter); ch != "" && !lead {
		b.WriteString("## Your charter\n" + ch + "\n\n")
	}
	if lead {
		if len(roster) > 0 {
			b.WriteString("## Roles you may hire\n")
			for _, r := range roster {
				if r.Name == LeadRoleName {
					continue
				}
				b.WriteString("- " + r.Name + " (" + r.Label + ")")
				if strings.TrimSpace(r.Description) != "" {
					b.WriteString(": " + strings.TrimSpace(r.Description))
				}
				b.WriteString("\n")
			}
			b.WriteString("\n")
		}
		b.WriteString("The user works through you. Use team_roster, team_hire, team_dismiss, team_interrupt, team_message, team_update_plan, team_request_gate and team_finish to run the team.")
	} else {
		b.WriteString("You report to the team's lead. Use team_roster, team_message, team_report (progress / result / blocked) and team_request_gate to coordinate. Use team_message to message any teammate directly — go straight to whoever has the answer or needs the handoff instead of routing through the lead. A message with no team frame is from the user: pass it on to the lead when it matters to the team.")
	}
	return b.String()
}

func cleanHeader(s string) string {
	s = strings.Map(func(r rune) rune {
		if r == ']' || r == '\n' || r == '\r' || r == '·' {
			return ' '
		}
		return r
	}, s)
	return strings.Join(strings.Fields(s), " ")
}

// FormatTeamMessage wraps inter-member team communication so the recipient and
// chat UI can distinguish teammate traffic from direct user messages.
func FormatTeamMessage(kind, fromRole, fromName, body string, artifacts []string) string {
	kind = strings.ToLower(strings.TrimSpace(kind))
	if kind == "" {
		kind = "note"
	}
	sender := cleanHeader(fromName)
	role := cleanHeader(fromRole)
	headerFrom := sender
	if role != "" && !strings.EqualFold(role, sender) {
		if sender != "" {
			headerFrom = role + " · " + sender
		} else {
			headerFrom = role
		}
	}
	if headerFrom == "" {
		headerFrom = "teammate"
	}
	var b strings.Builder
	b.WriteString("[Team " + kind + " · " + headerFrom + "]\n\n")
	b.WriteString(strings.TrimSpace(body))
	var cleanArtifacts []string
	for _, a := range artifacts {
		if a = strings.TrimSpace(a); a != "" {
			cleanArtifacts = append(cleanArtifacts, a)
		}
	}
	if len(cleanArtifacts) > 0 {
		b.WriteString("\n\nArtifacts:\n")
		for _, a := range cleanArtifacts {
			b.WriteString("- " + a + "\n")
		}
	}
	b.WriteString("\n\n" + teamMessageClosing)
	return b.String()
}

// FormatTeamCharter builds the initial framed prompt sent to a hired teammate.
func FormatTeamCharter(title, charter, leadName string) string {
	body := strings.TrimSpace(charter)
	if t := strings.TrimSpace(title); t != "" {
		body = "Charter (" + t + "):\n\n" + body
	}
	return FormatTeamMessage("charter", LeadRoleName, leadName, body, nil)
}

// RelayInstruction builds an unframed user instruction asking one team member
// to pass a message along to another teammate via team_message.
func RelayInstruction(targetName, targetRole, body string) string {
	name := cleanHeader(targetName)
	role := cleanHeader(targetRole)
	label := name
	if role != "" && !strings.EqualFold(role, name) {
		if label != "" {
			label = label + " (" + role + ")"
		} else {
			label = role
		}
	}
	if label == "" {
		label = "your teammate"
	}
	return "Pass this to " + label + " with `team_message`, in your own words where that helps, and carry on with your work:\n\n" + strings.TrimSpace(body)
}
