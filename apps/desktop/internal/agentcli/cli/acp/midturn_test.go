package acp

import (
	"testing"

	"qterm/internal/agentcli/core"
)

func TestModelAndEffortWaitForTheTurnOnAnAgentThatCantSteer(t *testing.T) {
	c := &connection{
		host:      &subHost{},
		turnsOpen: 1,
		configOptions: []jsonValue{{
			"id": "thought_level", "category": "thought_level",
			"options": []any{map[string]any{"value": "low"}, map[string]any{"value": "high"}},
		}},
	}
	if got := c.MidTurnChanges(); got != (core.ChatMidTurnChanges{PermissionMode: true}) {
		t.Fatalf("only the mode applies mid-turn: %+v", got)
	}
	// Nothing reaches the agent mid-turn (no rpc here to take it).
	if err := c.applyModel("big"); err != nil {
		t.Fatal(err)
	}
	if err := c.applyEffort("high"); err != nil {
		t.Fatal(err)
	}
	if c.heldModel == nil || *c.heldModel != "big" || c.heldEffort == nil || *c.heldEffort != "high" {
		t.Fatalf("held for the next turn: model=%v effort=%v", c.heldModel, c.heldEffort)
	}
	c.closing = true
	c.applyHeld()
	if c.heldModel != nil || c.heldEffort != nil {
		t.Fatal("a closing chat drops what it held")
	}
}

func TestSteeringAgentTakesModelAndEffortMidTurn(t *testing.T) {
	c := &connection{agent: Agent{Steers: true}, turnsOpen: 1}
	if got := c.MidTurnChanges(); got != (core.ChatMidTurnChanges{PermissionMode: true, Model: true, Effort: true}) {
		t.Fatalf("all apply mid-turn: %+v", got)
	}
	if c.holdForNextTurn() {
		t.Fatal("nothing waits on an agent that steers")
	}
}
