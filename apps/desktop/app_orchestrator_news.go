package main

import (
	"strings"

	"qterm/internal/config"
	"qterm/internal/mdtext"
	"qterm/internal/notch"
	"qterm/internal/notify"
	"qterm/internal/orchestrators"
	"qterm/internal/project"
)

// What an orchestrator tells the user. Its members answer to their lead and the
// lead's routine turns are nobody's news (see notifyRuleFor), so the team speaks
// as one, twice: when it is held at an approval, and when it is done.

// orchestratorTabPrefix is how the window names an orchestrator's tab, an id no
// session can have (see packages/ui/src/lib/workspaceTabs.ts).
const orchestratorTabPrefix = "qterm-orchestrator:"

// orchestratorNewsMax is how much of a summary fits on a banner.
const orchestratorNewsMax = 180

func orchestratorTabID(orchestratorID string) string { return orchestratorTabPrefix + orchestratorID }

func (a *App) orchestratorByTab(tabID string) (config.OrchestratorMeta, bool) {
	id, ok := strings.CutPrefix(tabID, orchestratorTabPrefix)
	if !ok {
		return config.OrchestratorMeta{}, false
	}
	return a.orchestratorMeta(id)
}

// orchestratorRow is an orchestrator as the lists outside the window show one.
func (a *App) orchestratorRow(t config.OrchestratorMeta) AgentActivityRow {
	row := AgentActivityRow{SessionID: orchestratorTabID(t.ID), Name: t.Title}
	if a.projects != nil {
		if p, ok := a.projects.Get(t.ProjectID); ok && p.ID != project.HomeID {
			row.Project, row.Color = p.Name, p.Color
		}
	}
	return row
}

// announceGate tells the user a member is held until they approve.
func (a *App) announceGate(gate config.OrchestratorGateMeta) {
	body := mdtext.Preview(gate.Summary, orchestratorNewsMax)
	a.announceOrchestrator(gate.OrchestratorID, notch.KindApproval, "needs your approval", titleOr(body, gate.Checkpoint))
}

// gateSettled takes down the word of an answered approval, and brings up the
// next one waiting: what was shown may be the one just answered.
func (a *App) gateSettled(orchestratorID string) {
	a.withdraw(orchestratorTabID(orchestratorID))
	if next, ok := a.openGate(orchestratorID); ok {
		a.announceGate(next)
	}
}

// announceOrchestratorDone replaces whatever approval was still up.
func (a *App) announceOrchestratorDone(orchestratorID, summary string) {
	a.withdraw(orchestratorTabID(orchestratorID))
	// A team a bot keeps reports to it, and the bot says what matters.
	if _, kept := a.owners().KeeperOfTeam(orchestratorID); kept {
		return
	}
	a.announceOrchestrator(orchestratorID, notch.KindDone, "is done", mdtext.Preview(summary, orchestratorNewsMax))
}

// announceOrchestrator speaks for a team, unless the user turned that off or is
// looking at it.
func (a *App) announceOrchestrator(orchestratorID string, kind notch.Kind, suffix, body string) {
	t, ok := a.orchestratorMeta(orchestratorID)
	if !ok || a.poster == nil {
		return
	}
	tab := orchestratorTabID(t.ID)
	if !notify.Should(notify.Decision{
		Kind: notify.KindTaskComplete, SessionID: tab, AppActive: a.appIsFront(),
		FocusedID: a.focusedSession(), Enabled: config.NotifyAgentEnabled(a.store.Get()),
	}) {
		return
	}
	a.announce(announcement{tag: tab, kind: kind, title: strings.TrimSpace(t.Title + " " + suffix), body: body, sessionID: tab})
}

// finishedIn reports whether a session is the lead of an orchestrator that was
// finished during the turn that began at since (epoch ms).
func (a *App) finishedIn(sessionID string, since int64) bool {
	if a.store == nil {
		return false
	}
	for _, t := range a.store.Get().Orchestrators {
		if t.LeadSessionID == sessionID && t.Status == orchestrators.StatusDone && t.EndedAt >= since {
			return true
		}
	}
	return false
}
