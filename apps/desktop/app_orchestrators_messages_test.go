package main

import (
	"strings"
	"testing"

	"qterm/internal/control"
	"qterm/internal/orchestrators"
)

func TestOrchestratorCoordinationMessagesAndRelay(t *testing.T) {
	a, h, delivered := newTestOrchestratorHarness(t)

	// 1. team_message records its kind.
	if _, err := control.RunTool(h, "team_message", "builder-s", map[string]any{
		"to": "tester-s", "kind": "handoff", "body": "Ready to test /v2/health.",
	}); err != nil {
		t.Fatalf("team_message: %v", err)
	}

	// 2. team_report records its kind.
	if _, err := control.RunTool(h, "team_report", "builder-s", map[string]any{
		"kind": "progress", "body": "50% complete.",
	}); err != nil {
		t.Fatalf("team_report: %v", err)
	}

	// 3. Direct unframed user message via SendOrchestratorMessage.
	if err := a.SendOrchestratorMessage("t1", "builder-s", "Use strict mode.", ""); err != nil {
		t.Fatalf("SendOrchestratorMessage direct: %v", err)
	}
	if msgs := (*delivered)["builder-s"]; len(msgs) != 1 || msgs[0] != "Use strict mode." {
		t.Fatalf("expected unframed direct user message, got %#v", msgs)
	}

	a.chat.SetWorking("builder-s", false)

	// 4. Relay instruction via SendOrchestratorMessage with relayToSessionID.
	if err := a.SendOrchestratorMessage("t1", "builder-s", "Share the schema changes.", "tester-s"); err != nil {
		t.Fatalf("SendOrchestratorMessage relay: %v", err)
	}
	if msgs := (*delivered)["builder-s"]; len(msgs) != 2 || !strings.Contains(msgs[1], "e2e suite (tester)") || !strings.Contains(msgs[1], "Share the schema changes.") {
		t.Fatalf("expected relay instruction delivered to builder-s, got %#v", msgs)
	}

	// Relay to self is rejected.
	if err := a.SendOrchestratorMessage("t1", "builder-s", "loop", "builder-s"); err == nil {
		t.Fatal("expected refusal relaying to self")
	}

	// 5. Verify ListOrchestratorMessages contains all 4 records in order.
	records := a.ListOrchestratorMessages("t1")
	if len(records) != 4 {
		t.Fatalf("expected 4 recorded team messages, got %d: %+v", len(records), records)
	}
	if records[0].Kind != orchestrators.MessageKindHandoff || records[0].FromSessionID != "builder-s" || records[0].ToSessionID != "tester-s" {
		t.Fatalf("record 0 mismatch: %+v", records[0])
	}
	if records[1].Kind != orchestrators.MessageKindProgress || records[1].FromSessionID != "builder-s" || records[1].ToSessionID != "lead-s" {
		t.Fatalf("record 1 mismatch: %+v", records[1])
	}
	if records[2].Kind != orchestrators.MessageKindUser || records[2].ToSessionID != "builder-s" || records[2].RelayToSessionID != "" {
		t.Fatalf("record 2 mismatch: %+v", records[2])
	}
	if records[3].Kind != orchestrators.MessageKindRelay || records[3].ToSessionID != "builder-s" || records[3].RelayToSessionID != "tester-s" {
		t.Fatalf("record 3 mismatch: %+v", records[3])
	}

	// 6. The log outlives the orchestrator, with the cancel on record.
	if err := a.DeleteOrchestrator("t1"); err != nil {
		t.Fatalf("DeleteOrchestrator: %v", err)
	}
	got := a.ListOrchestratorMessages("t1")
	if len(got) < 5 || got[len(got)-1].Kind != orchestrators.MessageKindNote {
		t.Fatalf("expected the log kept after DeleteOrchestrator, got %+v", got)
	}
}
