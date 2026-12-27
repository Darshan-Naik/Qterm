package orchestrators

import (
	"fmt"
	"regexp"
	"strings"

	"qterm/internal/agentpick"
)

const orchestratorMessageClosing = "(From a teammate, not the user.)"

// Team limits. Constants, not settings: they are safety rails.
const (
	// MaxMembers caps a team's live seats, the lead included.
	MaxMembers = 8
	// MinRoles is how many distinct roles must take part, the lead included,
	// before a team may finish: a lead may not quietly do it all alone.
	MinRoles = 2
)

// PromptInput is everything a seat's standing brief is built from.
type PromptInput struct {
	Role              RoleSpec
	OrchestratorTitle string
	Brief             string
	Charter           string
	Lead              bool
	ApprovalMode      string
	// ReportsTo names who a member reports to ("" = the lead).
	ReportsTo string
	// Roster is every role anyone on the team may hire.
	Roster []RoleSpec
	// Agents are what there is for the lead to put its team on.
	Agents []agentpick.Option
	// Harness is the lead's inventory of skills and docs (see Harness).
	Harness string
}

// Instructions is a seat's standing brief: its role, how the team works, who
// it may hire, its task, and what its role obliges it to do.
func Instructions(in PromptInput) string {
	label := strings.TrimSpace(in.Role.Label)
	if label == "" {
		label = strings.TrimSpace(in.Role.Name)
	}
	if label == "" {
		label = "member"
	}
	parts := []string{"# " + label + " in the orchestrator \"" + strings.TrimSpace(in.OrchestratorTitle) + "\""}
	parts = append(parts, strings.TrimSpace(in.Role.SystemPrompt))
	parts = append(parts, sharedProtocol(in.ApprovalMode))
	parts = append(parts, rosterSection(in.Roster, in.Role.ID))
	task := "## This task\n\n" + orNone(in.Brief)
	if in.Lead {
		parts = append(parts, task, leadSection(), agentsSection(in.Agents))
		parts = append(parts, strings.TrimSpace(in.Harness))
	} else {
		reports := strings.TrimSpace(in.ReportsTo)
		if reports == "" {
			reports = "the lead"
		}
		parts = append(parts, task+"\n\n## Your charter\n\n"+orNone(in.Charter)+"\n\nYou report to **"+reports+"**.")
		parts = append(parts, sharedCheckout)
	}
	parts = append(parts, skillObligation(in.Role.RequiredSkills), resourceObligation(in.Role.Resources))
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if strings.TrimSpace(p) != "" {
			out = append(out, p)
		}
	}
	return strings.Join(out, "\n\n")
}

func orNone(s string) string {
	if s = strings.TrimSpace(s); s != "" {
		return s
	}
	return "(none given)"
}

func sharedProtocol(approvalMode string) string {
	gate := `This orchestrator runs AUTONOMOUSLY. ` + "`team_request_gate`" + ` returns an approval at once, so you may still call it at a genuine decision point, but nothing blocks waiting for a human.`
	if approvalMode == ApprovalGated {
		gate = `This orchestrator is GATED. Before anything irreversible (committing, pushing, deleting) call ` + "`team_request_gate`" + ` with an honest summary and wait. The call returns the human's decision. Respect a rejection: do what the note says instead of retrying the same thing.`
	}
	return `## You are on a team

This session is one member of a team working on a single task. You are not alone in this repository, and teammates cannot see your conversation. Coordinate ONLY through the team tools; anything you do not send is something nobody knows.

- ` + "`team_message`" + `: send any member a question, an answer, or a handoff. Go straight to whoever has the answer or needs the work instead of relaying through your lead.
- ` + "`team_report`" + `: tell whoever you report to how it is going. Kind 'progress' as you go, 'result' when your charter is done, 'blocked' when you genuinely cannot continue.
- ` + "`team_roster`" + `: who else is on the team and what state they are in.
- ` + "`team_interrupt`" + `: stop a teammate mid-turn when they are heading somewhere you know is wrong, or working on something that just became irrelevant. Say why; that reason is all they are told. It is not for hurrying someone along.
- ` + "`team_hire`" + `: bring someone on yourself. If you need a builder to act on what you found, hire one. They report to you, and you release them with ` + "`team_dismiss`" + ` when they are done.

If a teammate asks you something, answer it. They are blocked on you until you do.

## Who is speaking to you

A message that starts with a "[Team <kind> · <who>]" line came from a teammate, and that line says which one. A message with no such frame was typed to you directly by the user, who can speak to any member and can stop any member mid-turn.

The user outranks the team: do what they ask, even where it differs from what a teammate told you. But nobody else saw it. If what the user said changes your work, its scope or its outcome, tell whoever you report to with ` + "`team_report`" + `: say what the user asked and what you did about it, so the rest of the team is not planning against instructions that no longer hold.

` + gate
}

func rosterSection(roster []RoleSpec, exclude string) string {
	var lines []string
	for _, r := range roster {
		if r.ID == exclude || r.Name == LeadRoleName {
			continue
		}
		access := " (read-only)"
		if r.Writes {
			access = " (edits files)"
		}
		if len(r.Agents) > 0 {
			ids := make([]string, len(r.Agents))
			for i, a := range r.Agents {
				ids[i] = a.AdapterID
			}
			access += " (runs on " + strings.Join(ids, ", then ") + ")"
		}
		line := "- `" + r.Name + "`" + access
		if d := strings.TrimSpace(r.Description); d != "" {
			line += ": " + d
		}
		lines = append(lines, line)
	}
	if len(lines) == 0 {
		return "## Who you may hire\n\nNobody: this team has no other roles available."
	}
	return "## Who you may hire\n\nThese are the ONLY roles anyone on this team may hire. `team_hire` rejects anything else: you cannot invent a role, or change a role's prompt, permissions or obligations.\n\n" + strings.Join(lines, "\n")
}

func leadSection() string {
	return fmt.Sprintf(`## Running the team

What you decide is WHICH roles the work needs and HOW MANY of each. Members you hire can hire in turn, so watch the roster rather than assuming you made it. You are told when someone else hires.

The team can reach %d members in total, including you.

**This team needs at least %d roles, counting you.** You must hire at least one teammate: `+"`team_finish`"+` is refused while you are the only role that took part, and while a member still owes a skill its role requires.

Give each hire a charter specific enough to act on without asking you what you meant. Two members that would edit the same files should be one member.

`+"`switch_to_worktree`"+` takes the whole team to a branch of its own. If the work should not land in this checkout directly, do that before you hire.

Name a hire for the WORK, not for its role. The role is already shown beside the name, so "Builder · api middleware" reads as "Builder Builder api middleware". Call it "api middleware", "hooks ordering", "lint config".

## Finishing

When the work is done, call `+"`team_finish`"+` with an honest summary: what was done, what was not, and anything the user needs to decide. Members you have not dismissed are released for you.`, MaxMembers, MinRoles)
}

// agentsSection is what a lead can put its team on. Only what there is and what
// is wrong with it: which suits which work is for the model to judge.
func agentsSection(agents []agentpick.Option) string {
	if len(agents) == 0 {
		return ""
	}
	lines := make([]string, len(agents))
	for i, a := range agents {
		line := "- `" + a.Agent + "` (" + a.Name + ")"
		if a.Problem != "" {
			line += ", can't work now: " + a.Problem
		}
		models := make([]string, len(a.Models))
		for j, m := range a.Models {
			models[j] = m.ID
		}
		if len(models) > 0 {
			line += ": " + strings.Join(models, ", ")
		}
		lines[i] = line
	}
	return `## Which agents they run on

A member runs on the same agent as you unless you say otherwise. ` + "`team_hire`" + ` takes an ` + "`agent`" + `, a ` + "`model`" + ` and an ` + "`effort`" + `, so give each piece of work to whatever is best at it: a stronger model for the hard part, a quicker one for the routine, and a different agent from the builder's to review. A role above that says what it runs on is the user's choice; leave the agent out for that one.

` + strings.Join(lines, "\n") + `

That was when you started; ` + "`list_agents`" + ` says how things stand now.

## When a member can't go on

An agent can reach its usage limit, turn out not to be signed in, or stop on an error. You are told, with what you can do about it. Deal with it yourself: ` + "`team_reassign`" + ` puts another agent on the member's work with its conversation kept, and a usage limit is waited out by itself if the work can wait. Only bring the user in for what nobody else can do, such as signing in when no other agent will serve.`
}

const sharedCheckout = `## You share this checkout

Every member of this team works in the same working copy. Someone else may be editing while you are. Stay inside your charter, do not revert or tidy work you did not do, and if you need a file another member owns, ask them rather than editing it yourself. If your edits would get in someone's way regardless, ` + "`switch_to_worktree`" + ` gives you a checkout and branch of your own; your lead is told where.`

func skillObligation(skills []string) string {
	skills = CleanStringList(skills)
	if len(skills) == 0 {
		return ""
	}
	names := make([]string, len(skills))
	for i, s := range skills {
		names[i] = "`" + s + "`"
	}
	what, it := "these skills", "them"
	if len(skills) == 1 {
		what, it = "this skill", "it"
	}
	return "## Required for your role\n\nYou must invoke " + what + " during this task: " + strings.Join(names, ", ") + ".\n\nThis is checked. If you finish without having used " + it + ", your work is flagged as incomplete and the lead is told."
}

func resourceObligation(resources []string) string {
	resources = CleanStringList(resources)
	if len(resources) == 0 {
		return ""
	}
	return "## Read these first\n\nBefore you start, read:\n- " + strings.Join(resources, "\n- ") + "\n\nThey describe how this repository expects work like yours to be done."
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

// FormatOrchestratorMessage wraps inter-member team communication so the recipient and
// chat UI can distinguish teammate traffic from direct user messages.
func FormatOrchestratorMessage(kind, fromRole, fromName, body string, artifacts []string) string {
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
	b.WriteString("\n\n" + orchestratorMessageClosing)
	return b.String()
}

var memberMarkerRE = regexp.MustCompile(`^\[Team [a-z-]+ · .+\]\n`)

// IsOrchestratorMessage reports whether a message came from a teammate rather
// than the user.
func IsOrchestratorMessage(text string) bool { return memberMarkerRE.MatchString(text) }

// FormatOrchestratorCharter builds the initial framed prompt sent to a hired teammate.
func FormatOrchestratorCharter(title, charter, leadName string) string {
	body := strings.TrimSpace(charter)
	if t := strings.TrimSpace(title); t != "" {
		body = "Charter (" + t + "):\n\n" + body
	}
	return FormatOrchestratorMessage("charter", LeadRoleName, leadName, body, nil)
}

// RelayInstruction builds an unframed user instruction asking one team member
// to pass a message along to another teammate via team_message. The target's id
// is what team_message takes; two members can go by one name.
func RelayInstruction(targetID, targetName, targetRole, body string) string {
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
	return "Pass this to " + label + " with `team_message` (memberId: " + strings.TrimSpace(targetID) + "), in your own words where that helps, and carry on with your work:\n\n" + strings.TrimSpace(body)
}
