package main

import (
	"fmt"
	"strings"

	"qterm/internal/config"
	"qterm/internal/managed"
	"qterm/internal/orchestrators"
	"qterm/internal/sessionlaunch"
)

// Turning a session into an orchestrator. It keeps its conversation, so it leads
// with everything it has worked out so far. What changes is its role, which it
// takes up when its turn ends: its agent is started again to be given it.

type promoteInput struct {
	SessionID string
	Title     string
	Brief     string
	Approval  string
}

// promotionRefusal is why a session can't become a lead, nil when it can.
func (a *App) promotionRefusal(meta config.SessionMeta) error {
	st := a.harnessState()
	_, _, onTeam := a.orchestratorSeat(meta.ID)
	switch {
	case meta.Kind != sessionlaunch.KindAgent || !a.isChatView(meta.ID):
		return fmt.Errorf("Only a session in the chat view can lead a team.")
	case onTeam:
		return fmt.Errorf("This session is on a team already.")
	case managed.IsManaged(st, meta.ID) || managed.IsBotSession(st, meta.ID):
		return fmt.Errorf("A bot's session can't become an orchestrator.")
	case isMoving(meta.ID):
		return fmt.Errorf("This session is about to start again. Try once it has.")
	}
	if _, open := a.openTask(meta.ID); open {
		return fmt.Errorf("This session is working on a task it was given. Finish that first.")
	}
	_, err := a.crewAdapter(sessionAdapterID(meta.AdapterID, meta.AgentCLI))
	return err
}

// promoteToOrchestrator makes a session the lead of a team of its own. The error
// is for whoever asked.
func (a *App) promoteToOrchestrator(in promoteInput) (config.OrchestratorMeta, error) {
	// It leads on the agent the user picked for it, if one is.
	a.settleAgent(in.SessionID)
	meta, ok := a.sessionMeta(in.SessionID)
	if !ok {
		return config.OrchestratorMeta{}, fmt.Errorf("That session no longer exists.")
	}
	if err := a.promotionRefusal(meta); err != nil {
		return config.OrchestratorMeta{}, err
	}
	place := spawnPlace{projectID: normProjectID(meta.ProjectID), cwd: meta.Cwd}
	roster, err := orchestrators.Roster(a.orchestratorRoleLibrary(), nil, a.OrchestratorRolesOff(place.projectID))
	if err != nil {
		return config.OrchestratorMeta{}, err
	}
	// Taken before anything is on record: only one of two asking at once goes on.
	if _, busy := pendingMoves.LoadOrStore(meta.ID, struct{}{}); busy {
		return config.OrchestratorMeta{}, fmt.Errorf("This session is about to start again. Try once it has.")
	}
	pick := a.pickOf(meta)
	o, _ := a.seatLead(config.OrchestratorMeta{
		Title: in.Title, Brief: in.Brief, ProjectID: place.projectID, Cwd: a.worktreeOnly(place),
		ApprovalMode: in.Approval, RoleIDs: roster,
		AdapterID: pick.AdapterID, Model: pick.Model, Effort: pick.Effort,
	}, meta.ID, meta.Name)
	a.emit("orchestrators:changed")
	a.emit("sessions:changed")
	go func() {
		defer pendingMoves.Delete(meta.ID)
		a.waitForTurnToEnd(meta.ID)
		if _, ok := a.sessionMeta(meta.ID); !ok || a.shuttingDown {
			return
		}
		a.closeACP(meta.ID)
		a.newRoles.Store(meta.ID, struct{}{})
		_ = a.submitPrompt(meta.ID, "You are now the lead of an orchestrator, with a team to hire. Everything above is yours to build on.\n\n"+
			o.Brief+"\n\nWork out what is left to do, then hire the team you need. You no longer do the work yourself.")
	}()
	return o, nil
}

// PromoteToOrchestrator is the user turning a chat into an orchestrator. An empty
// brief carries on with what the session was doing.
func (a *App) PromoteToOrchestrator(sessionID, brief string) (OrchestratorDTO, error) {
	if a.store == nil || a.chat == nil {
		return OrchestratorDTO{}, errAppNotReady()
	}
	meta, _ := a.sessionMeta(strings.TrimSpace(sessionID))
	brief = strings.TrimSpace(brief)
	title := orchestratorTitleFromBrief(brief)
	if title == "" {
		title = titleOr(meta.Name, "Orchestrator")
		brief = fmt.Sprintf("Carry on with the work in the session %q, as a team.", meta.Name)
	}
	o, err := a.promoteToOrchestrator(promoteInput{
		SessionID: meta.ID, Title: title, Brief: brief, Approval: orchestrators.ApprovalAutonomous,
	})
	if err != nil {
		return OrchestratorDTO{}, err
	}
	return a.orchestratorDTO(o, a.store.Get()), nil
}
