package teams

import (
	"strings"
	"testing"
)

func TestFormatTeamMessage(t *testing.T) {
	msg := FormatTeamMessage("result", "builder", "api middleware", "Added rate limiter.", []string{"internal/api/limit.go"})
	if !strings.HasPrefix(msg, "[Team result · builder · api middleware]\n\n") {
		t.Fatalf("bad prefix: %q", msg)
	}
	if !strings.Contains(msg, "- internal/api/limit.go") {
		t.Fatalf("missing artifact: %q", msg)
	}
	if !strings.HasSuffix(msg, teamMessageClosing) {
		t.Fatalf("missing closing: %q", msg)
	}
}

func TestMemberInstructionsDetailed(t *testing.T) {
	leadSpec, _ := FindRole(BuiltInRoles(), LeadRoleName)
	out := MemberInstructionsDetailed(leadSpec, "Ship v2", "Launch payments", "", true, BuiltInRoles())
	for _, want := range []string{"team_hire", "team_dismiss", "team_update_plan", "builder (Builder)"} {
		if !strings.Contains(out, want) {
			t.Errorf("lead instructions missing %q", want)
		}
	}

	builderSpec, _ := FindRole(BuiltInRoles(), "builder")
	mem := MemberInstructionsDetailed(builderSpec, "Ship v2", "Launch payments", "Implement webhook handler", false, nil)
	for _, want := range []string{"Implement webhook handler", "team_report", "message any teammate directly", "A message with no team frame is from the user"} {
		if !strings.Contains(mem, want) {
			t.Errorf("member instructions missing %q", want)
		}
	}
}

func TestRelayInstruction(t *testing.T) {
	out := RelayInstruction("e2e suite", "tester", "Please re-run the payment tests.")
	if !strings.Contains(out, "e2e suite (tester)") || !strings.Contains(out, "team_message") || !strings.HasSuffix(out, "Please re-run the payment tests.") {
		t.Fatalf("unexpected RelayInstruction: %q", out)
	}
	if strings.HasPrefix(out, "[Team ") {
		t.Fatalf("relay instruction must be unframed user prompt, got %q", out)
	}
}
