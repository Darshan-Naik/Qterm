package acp

import (
	"slices"
	"testing"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

func levelsByModel(models []core.ChatModel) map[string][]string {
	out := map[string][]string{}
	for _, m := range models {
		out[m.ID] = m.Efforts
	}
	return out
}

func TestEachModelHasItsOwnLevels(t *testing.T) {
	t.Setenv("FAKE_OPTIONS", "1")
	conn, _ := startFake(t, Agent{EffortsPerModel: true}, chat.ModeAsk)
	models, err := conn.ListModels()
	if err != nil {
		t.Fatal(err)
	}
	by := levelsByModel(models)
	if !slices.Equal(by["quick"], []string{"low", "high"}) || !slices.Equal(by["deep"], []string{"low", "high", "max"}) || models[1].DefaultEffort != "high" {
		t.Fatalf("asked for each: %+v", models)
	}
}

func TestLevelsFollowTheModel(t *testing.T) {
	t.Setenv("FAKE_OPTIONS", "1")
	conn, _ := startFake(t, Agent{}, chat.ModeAsk)
	initial, err := conn.ListModels()
	if err != nil {
		t.Fatal(err)
	}
	if len(initial) == 0 || initial[0].DefaultEffort == "" {
		t.Fatalf("expected default effort from initial thought_level currentValue, got %+v", initial)
	}
	if err := conn.SetModel("deep"); err != nil {
		t.Fatal(err)
	}
	models, _ := conn.ListModels()
	if got := levelsByModel(models)["deep"]; !slices.Contains(got, "max") {
		t.Fatalf("those of the one it is now on: %v", got)
	}
}

func TestModeIDs(t *testing.T) {
	c := &connection{
		agent:        Agent{Modes: map[string][]string{chat.ModeAsk: {"approve"}, chat.ModeAcceptEdits: {"approve"}, chat.ModeFullAccess: {"auto"}}},
		modeIDs:      []string{"https://example.com/modes#approve", "auto", "chat"},
		openedInMode: "auto", permissionMode: chat.ModePlan,
	}
	if got := c.effectiveModeID(chat.ModeAsk); got != "https://example.com/modes#approve" {
		t.Fatalf("named by a link: %q", got)
	}
	for range 20 {
		if got := c.appModeFor("auto"); got != chat.ModeFullAccess {
			t.Fatalf("what never asks is full access: %q", got)
		}
	}
	other := &connection{agent: Agent{Modes: map[string][]string{chat.ModePlan: {"plan"}}}, modeIDs: []string{"code", "plan"}, openedInMode: "code"}
	if got := other.effectiveModeID(chat.ModeAsk); got != "code" {
		t.Fatalf("out of a plan, back to how it opened: %q", got)
	}
}
