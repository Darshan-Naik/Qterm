package main

import (
	"testing"
	"time"

	"qterm/internal/activity"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/orchestrators"
)

func newGatedTeam(t *testing.T) (*App, *controlHost, *badgePoster) {
	t.Helper()
	a, h, _ := newTestOrchestratorHarness(t)
	p := &badgePoster{}
	a.poster = p
	a.chat.SetTurnObserver(a.onChatTurn)
	trackActivity(a)
	a.updateOrchestrator("t1", func(tm *config.OrchestratorMeta) { tm.ApprovalMode = orchestrators.ApprovalGated })
	return a, h, p
}

func openGates(a *App) []config.OrchestratorGateMeta {
	var out []config.OrchestratorGateMeta
	for _, g := range a.store.Get().OrchestratorGates {
		if g.Decision == "" {
			out = append(out, g)
		}
	}
	return out
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for i := 0; i < 400; i++ {
		if ok() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal(what)
}

func TestTwoMembersCanWaitForApprovalAtOnce(t *testing.T) {
	a, h, p := newGatedTeam(t)
	answers := map[string]chan string{"builder-s": make(chan string, 1), "tester-s": make(chan string, 1)}
	for i, who := range []string{"builder-s", "tester-s"} {
		go func() {
			out, err := control.RunTool(h, "team_request_gate", who, map[string]any{"checkpoint": "push", "summary": "**Push** for " + who})
			if err != nil {
				answers[who] <- err.Error()
				return
			}
			answers[who] <- out.(map[string]any)["decision"].(string)
		}()
		eventually(t, "the gate never opened", func() bool { return len(openGates(a)) == i+1 && len(p.sent()) == i+1 })
	}
	first := p.sent()[0]
	if first.Title != "Ship needs your approval" || first.Body != "Push for builder-s" || first.SessionID != orchestratorTabID("t1") {
		t.Fatalf("the user wasn't told what waits: %+v", first)
	}

	gates := openGates(a)
	if got := orchestratorByID(a, "t1").OpenGate; got == nil || got.ID != gates[0].ID {
		t.Fatalf("the one that waited longest shows first: %+v", got)
	}
	decide := func(id, decision string) {
		t.Helper()
		if err := a.ResolveOrchestratorGate(ResolveOrchestratorGateDecision{GateID: id, Decision: decision}); err != nil {
			t.Fatal(err)
		}
	}
	decide(gates[0].ID, orchestrators.GateApproved)
	if got := <-answers["builder-s"]; got != orchestrators.GateApproved {
		t.Fatalf("builder got %q", got)
	}
	if got := orchestratorByID(a, "t1"); got.Status != orchestrators.StatusAwaitingApproval || got.OpenGate == nil {
		t.Fatalf("someone still waits: %+v", got)
	}
	if last := p.sent()[len(p.sent())-1]; last.Body != "Push for tester-s" {
		t.Fatalf("the next one should be brought up: %+v", last)
	}
	decide(gates[1].ID, orchestrators.GateRejected)
	if got := <-answers["tester-s"]; got != orchestrators.GateRejected {
		t.Fatalf("tester got %q", got)
	}
	if got := orchestratorByID(a, "t1").Status; got != orchestrators.StatusActive {
		t.Fatalf("nothing is left to wait for: %s", got)
	}
}

func TestFinishedOrchestratorIsAnnouncedOnce(t *testing.T) {
	needsAScreen(t)
	a, h, p := newGatedTeam(t)
	a.activity.Apply("lead-s", activity.Event{Kind: activity.Prompt})
	if _, err := control.RunTool(h, "team_finish", "lead-s", map[string]any{"summary": "Rate limiting is in.\n\nDetails."}); err != nil {
		t.Fatal(err)
	}
	a.activity.Apply("lead-s", activity.Event{Kind: activity.TurnEnd})
	if got := p.sent(); len(got) != 1 || got[0].Title != "Ship is done" || got[0].Body != "Rate limiting is in." {
		t.Fatalf("one word that it is done: %+v", got)
	}
	// Asked something afterwards, the lead is a session like any other.
	time.Sleep(2 * time.Millisecond)
	a.activity.Seen("lead-s")
	finishTurn(a, "lead-s")
	if got := p.sent(); len(got) != 2 {
		t.Fatalf("a later turn is news again: %+v", got)
	}

	a.focusedSessionID = orchestratorTabID("t1")
	p.active = true
	a.announceOrchestratorDone("t1", "x")
	if len(p.sent()) != 2 {
		t.Fatal("told about what is on screen")
	}
}
