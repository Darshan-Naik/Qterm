package orchestrators

import (
	"strings"
	"testing"

	"qterm/internal/agentpick"
)

func TestFormatOrchestratorMessage(t *testing.T) {
	msg := FormatOrchestratorMessage("result", "builder", "api middleware", "Added rate limiter.", []string{"internal/api/limit.go"})
	if !strings.HasPrefix(msg, "[Team result · builder · api middleware]\n\n") {
		t.Fatalf("bad prefix: %q", msg)
	}
	if !strings.Contains(msg, "- internal/api/limit.go") {
		t.Fatalf("missing artifact: %q", msg)
	}
	if !strings.HasSuffix(msg, orchestratorMessageClosing) {
		t.Fatalf("missing closing: %q", msg)
	}
}

func TestInstructions(t *testing.T) {
	leadSpec, _ := FindRole(BuiltInRoles(), LeadRoleName)
	roster := BuiltInRoles()
	roster[4].Agents = []agentpick.Pick{{AdapterID: "codex"}, {AdapterID: "claude", Model: "opus"}}
	out := Instructions(PromptInput{
		Role: leadSpec, OrchestratorTitle: "Ship v2", Brief: "Launch payments", Lead: true,
		ApprovalMode: ApprovalGated, Roster: roster, Harness: "## What this repository gives you\n\n- Docs: README.md",
		Agents: []agentpick.Option{{Agent: "codex", Name: "Codex", Models: []agentpick.ModelOption{{ID: "big"}, {ID: "small"}}, Problem: "not signed in"}},
	})
	for _, want := range []string{"team_hire", "team_dismiss", "`builder` (edits files)", "`reviewer` (read-only) (runs on codex, then claude)", "- `codex` (Codex), can't work now: not signed in: big, small", "team_reassign", "switch_to_worktree", "Launch payments", "at least 2 roles", "8 members", "The user outranks the team", "GATED", "Name a hire for the WORK", "README.md"} {
		if !strings.Contains(out, want) {
			t.Errorf("lead instructions missing %q", want)
		}
	}
	if strings.Contains(out, "`lead`") {
		t.Error("lead is not hireable")
	}
	if strings.Contains(out, "—") {
		t.Error("no em dashes")
	}

	builderSpec, _ := FindRole(BuiltInRoles(), "builder")
	builderSpec.RequiredSkills = []string{"web:typescript"}
	builderSpec.Resources = []string{"docs/"}
	mem := Instructions(PromptInput{
		Role: builderSpec, OrchestratorTitle: "Ship v2", Brief: "Launch payments", Charter: "Implement webhook handler",
		ReportsTo: "schema (architect)", Roster: BuiltInRoles(), ApprovalMode: ApprovalAutonomous,
	})
	for _, want := range []string{"Implement webhook handler", "team_report", "schema (architect)", "You share this checkout", "AUTONOMOUSLY", "`web:typescript`", "- docs/", "Who you may hire", "with no such frame was typed to you directly by the user"} {
		if !strings.Contains(mem, want) {
			t.Errorf("member instructions missing %q", want)
		}
	}
	if strings.Contains(mem, "—") {
		t.Error("no em dashes")
	}
}

func TestRelayInstruction(t *testing.T) {
	out := RelayInstruction("s-42", "e2e suite", "tester", "Please re-run the payment tests.")
	if !strings.Contains(out, "e2e suite (tester)") || !strings.Contains(out, "`team_message` (memberId: s-42)") || !strings.HasSuffix(out, "Please re-run the payment tests.") {
		t.Fatalf("unexpected RelayInstruction: %q", out)
	}
	if strings.HasPrefix(out, "[Team ") {
		t.Fatalf("relay instruction must be unframed user prompt, got %q", out)
	}
}
