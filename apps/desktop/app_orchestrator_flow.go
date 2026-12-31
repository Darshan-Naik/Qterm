package main

import (
	"fmt"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentpick"
	"qterm/internal/config"
	"qterm/internal/managed"
	"qterm/internal/orchestrators"
	"qterm/internal/sessionlaunch"
)

// An orchestrator's lifecycle: hiring, releasing, interrupting, gates, finishing and
// cancelling. The control tools are an authorisation shell over these; every
// rule about what an orchestrator may do lives here, and every event lands on the
// orchestrator's coordination log.

// orchestratorGateTimeout is how long a gate holds a member's tool call open. Long,
// since a human stepping away is normal, but not unbounded.
const orchestratorGateTimeout = 6 * time.Hour

// orchestratorFail is a refusal written for the agent that will read it.
type orchestratorFail string

func (e orchestratorFail) Error() string { return string(e) }

func orchestratorFailf(format string, args ...any) error {
	return orchestratorFail(fmt.Sprintf(format, args...))
}

func orchestratorEnded(status string) bool {
	return status == orchestrators.StatusDone || status == orchestrators.StatusCancelled
}

// noteMemberTurn keeps a member's place in its job in step with its agent.
func (a *App) noteMemberTurn(sessionID string, working, failed bool) {
	t, seat, ok := a.orchestratorSeat(sessionID)
	if !ok {
		return
	}
	next := orchestrators.AfterTurn(seat.State, working, failed, orchestrators.AtGate(a.store.Get().OrchestratorGates, t.ID, sessionID))
	if next == seat.State {
		return
	}
	a.setSeatState(t.ID, sessionID, next)
	a.emit("orchestrators:changed")
}

// startOrchestrators pauses the orchestrators whose agents went down with the last run.
func (a *App) startOrchestrators() {
	a.onTurnFailure(a.memberFailed)
	var paused []string
	_ = a.store.Update(func(cfg *config.AppConfig) { paused = orchestrators.PauseAtLaunch(cfg) })
	for _, id := range paused {
		a.logOrchestrator(id, orchestrators.MessageKindNote, nil, nil, "Paused: the app closed while the orchestrator was working.", nil)
	}
}

func isLeadSeat(m config.OrchestratorMemberMeta) bool { return m.Role == managed.LeadRoleName }

// memberLabel is how a member is named on the record: "api middleware (builder)".
func memberLabel(m config.OrchestratorMemberMeta) string {
	name := strings.TrimSpace(m.Name)
	if name == "" {
		return m.Role
	}
	if m.Role == "" || strings.EqualFold(name, m.Role) {
		return name
	}
	return name + " (" + m.Role + ")"
}

func (a *App) orchestratorMeta(orchestratorID string) (config.OrchestratorMeta, bool) {
	if a.store == nil {
		return config.OrchestratorMeta{}, false
	}
	for _, t := range a.store.Get().Orchestrators {
		if t.ID == orchestratorID {
			return t, true
		}
	}
	return config.OrchestratorMeta{}, false
}

func (a *App) orchestratorSeats(orchestratorID string) []config.OrchestratorMemberMeta {
	if a.store == nil {
		return nil
	}
	var out []config.OrchestratorMemberMeta
	for _, m := range a.store.Get().OrchestratorMembers {
		if m.OrchestratorID == orchestratorID {
			out = append(out, m)
		}
	}
	return out
}

func seatBySession(seats []config.OrchestratorMemberMeta, sessionID string) (config.OrchestratorMemberMeta, bool) {
	for _, m := range seats {
		if m.SessionID == sessionID {
			return m, true
		}
	}
	return config.OrchestratorMemberMeta{}, false
}

func leadSeat(seats []config.OrchestratorMemberMeta) (config.OrchestratorMemberMeta, bool) {
	for _, m := range seats {
		if isLeadSeat(m) {
			return m, true
		}
	}
	return config.OrchestratorMemberMeta{}, false
}

func (a *App) updateSeat(orchestratorID, sessionID string, fn func(m *config.OrchestratorMemberMeta)) {
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.OrchestratorMembers {
			if cfg.OrchestratorMembers[i].OrchestratorID == orchestratorID && cfg.OrchestratorMembers[i].SessionID == sessionID {
				fn(&cfg.OrchestratorMembers[i])
				return
			}
		}
	})
}

func (a *App) setSeatState(orchestratorID, sessionID, state string) {
	a.updateSeat(orchestratorID, sessionID, func(m *config.OrchestratorMemberMeta) { m.State = state })
}

func (a *App) updateOrchestrator(orchestratorID string, fn func(t *config.OrchestratorMeta)) {
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Orchestrators {
			if cfg.Orchestrators[i].ID == orchestratorID {
				fn(&cfg.Orchestrators[i])
				return
			}
		}
	})
}

// logOrchestrator puts an event on the team's record. from/to may be empty (the
// user, or the app itself).
func (a *App) logOrchestrator(orchestratorID, kind string, from, to *config.OrchestratorMemberMeta, body string, artifacts []string) {
	rec := orchestrators.MessageRecord{OrchestratorID: orchestratorID, Kind: kind, Body: body, Artifacts: artifacts}
	if from != nil {
		rec.FromSessionID, rec.FromName = from.SessionID, from.Name
	}
	if to != nil {
		rec.ToSessionID, rec.ToName = to.SessionID, to.Name
	}
	a.recordOrchestratorMessage(rec)
}

// tellMember delivers text to a member, unless it was released since: sending
// would start its agent again.
func (a *App) tellMember(orchestratorID, sessionID, text string) {
	if seat, ok := seatBySession(a.orchestratorSeats(orchestratorID), sessionID); ok && seat.State == "dismissed" {
		return
	}
	_ = a.submitPrompt(sessionID, text)
}

// tellSeat puts a message on the team's record and in front of its recipient.
func (a *App) tellSeat(orchestratorID, kind string, from *config.OrchestratorMemberMeta, to config.OrchestratorMemberMeta, body string) {
	a.logOrchestrator(orchestratorID, kind, from, &to, body, nil)
	a.tellMember(orchestratorID, to.SessionID, orchestrators.FormatOrchestratorMessage(kind, from.Role, from.Name, body, nil))
}

// seatWrites reports whether a seat may edit files: the flag it was hired
// with, or its role's for seats recorded before the flag was.
func (a *App) seatWrites(seat config.OrchestratorMemberMeta) bool {
	if seat.Writes {
		return true
	}
	library := a.orchestratorRoleLibrary()
	if r, ok := orchestrators.FindRole(library, seat.RoleID); ok {
		return r.Writes
	}
	if r, ok := orchestrators.FindRole(library, seat.Role); ok {
		return r.Writes
	}
	return false
}

// ── hiring ──────────────────────────────────────────────────────────────────

type teamHireInput struct {
	OrchestratorID string
	BySession      string
	Role           string
	Title          string
	Charter        string
	ReportsTo      string
	// Agent is what whoever hires asked for, if anything.
	Agent agentpick.Pick
}

// hireOrchestratorMember adds a seat to an orchestrator and starts it on its charter. Any
// member may hire. Hiring after the orchestrator ended reopens it: the status records
// what happened, not what the lead may now be asked to do.
func (a *App) hireOrchestratorMember(in teamHireInput) (config.OrchestratorMemberMeta, error) {
	t, ok := a.orchestratorMeta(in.OrchestratorID)
	if !ok {
		return config.OrchestratorMemberMeta{}, orchestratorFail("That orchestrator no longer exists.")
	}
	seats := a.orchestratorSeats(t.ID)
	hirer, _ := seatBySession(seats, in.BySession)
	charter := strings.TrimSpace(in.Charter)
	if charter == "" {
		return config.OrchestratorMemberMeta{}, orchestratorFail("Need a charter.")
	}

	allowed := a.orchestratorAllowedRoles(t)
	var spec *orchestrators.RoleSpec
	wanted := strings.TrimSpace(in.Role)
	for i := range allowed {
		r := &allowed[i]
		if r.ID == wanted || strings.EqualFold(r.Name, wanted) || strings.EqualFold(r.Label, wanted) {
			spec = r
			break
		}
	}
	if spec == nil {
		names := make([]string, 0, len(allowed))
		for _, r := range allowed {
			names = append(names, r.Name)
		}
		if len(names) == 0 {
			return config.OrchestratorMemberMeta{}, orchestratorFail("This orchestrator has no roles you can hire. Report this and finish.")
		}
		return config.OrchestratorMemberMeta{}, orchestratorFailf("There is no role called %q on this team. You may hire: %s.", wanted, strings.Join(names, ", "))
	}

	live := 0
	for _, m := range seats {
		if m.State != "dismissed" {
			live++
		}
	}
	if live >= orchestrators.MaxMembers {
		return config.OrchestratorMemberMeta{}, orchestratorFailf("This team already has %d members, which is its limit. Dismiss someone with team_dismiss before hiring again.", live)
	}

	reportsTo := hirer
	if id := strings.TrimSpace(in.ReportsTo); id != "" {
		m, ok := seatBySession(seats, id)
		if !ok {
			return config.OrchestratorMemberMeta{}, orchestratorFail("reportsTo is not on this team. Use team_roster to see who is.")
		}
		if m.State == "dismissed" {
			return config.OrchestratorMemberMeta{}, orchestratorFailf("%s has already been released.", memberLabel(m))
		}
		reportsTo = m
	}

	pick, err := a.pickForRole(t, *spec, in.Agent)
	if err != nil {
		return config.OrchestratorMemberMeta{}, orchestratorFail(err.Error())
	}
	if _, err := a.crewAdapter(pick.AdapterID); err != nil {
		return config.OrchestratorMemberMeta{}, err
	}

	if orchestratorEnded(t.Status) {
		was := "closed"
		if t.Status == orchestrators.StatusCancelled {
			was = "been cancelled"
		}
		a.updateOrchestrator(t.ID, func(tm *config.OrchestratorMeta) {
			tm.Status = orchestrators.StatusActive
			tm.EndedAt = 0
			tm.EndedReason = ""
		})
		a.logOrchestrator(t.ID, orchestrators.MessageKindNote, nil, nil, "Reopened: hired again after the orchestrator had "+was+".", nil)
	}

	title := strings.TrimSpace(in.Title)
	if title == "" {
		title = spec.Label
	}
	sess, err := a.createAgentSession(sessionlaunch.Spec{
		ProjectID: t.ProjectID,
		Cwd:       t.Cwd,
		Name:      title,
		NameFixed: true,
		AdapterID: pick.AdapterID,
		View:      sessionlaunch.ViewChat,
		ParentID:  t.LeadSessionID,
		CreatedBy: "orchestrator",
	})
	if err != nil {
		return config.OrchestratorMemberMeta{}, err
	}
	// The seat is on record before anything starts its chat: the chat reads
	// its role, prompt and read-only flag from it.
	member := config.OrchestratorMemberMeta{
		OrchestratorID: t.ID, SessionID: sess.ID, Role: spec.Name, RoleID: spec.ID,
		Name: title, Charter: charter, ReportsTo: reportsTo.SessionID,
		Writes: spec.Writes, AdapterID: pick.AdapterID, State: "active",
		SkillsRequired: orchestrators.CleanStringList(spec.RequiredSkills),
		HiredAt:        time.Now().UnixMilli(),
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.OrchestratorMembers = append(cfg.OrchestratorMembers, member)
	})
	a.applyChatChoices(sess.ID, pick.Model, pick.Effort, "")
	var from *config.OrchestratorMemberMeta
	if hirer.SessionID != "" {
		from = &hirer
	}
	a.logOrchestrator(t.ID, orchestrators.MessageKindHire, from, &member, fmt.Sprintf("Hired as %s on %s. %s", spec.Label, agentName(pick.AdapterID), charter), nil)

	// Anyone can hire, so the lead is told when someone else does; otherwise
	// it plans against an orchestrator it no longer knows the shape of.
	seats = a.orchestratorSeats(t.ID)
	if lead, ok := leadSeat(seats); ok && hirer.SessionID != "" && hirer.SessionID != lead.SessionID {
		live := 0
		for _, m := range seats {
			if m.State != "dismissed" {
				live++
			}
		}
		body := fmt.Sprintf("I hired %s (%s): %s\n\nThey report to %s. The team is now %d members.", title, spec.Name, charter, memberLabel(reportsTo), live)
		a.tellSeat(t.ID, orchestrators.MessageKindNote, &hirer, lead, body)
	}

	fromRole, fromName := orchestrators.LeadRoleName, t.Title+" · lead"
	if hirer.SessionID != "" {
		fromRole, fromName = hirer.Role, hirer.Name
	}
	a.tellMember(t.ID, sess.ID, orchestrators.FormatOrchestratorMessage("charter", fromRole, fromName, "Begin your charter.\n\n"+charter, nil))
	if a.app != nil {
		a.emit("orchestrators:changed")
		a.emit("sessions:changed")
	}
	return member, nil
}

// ── interrupting and releasing ──────────────────────────────────────────────

// interruptOrchestratorMember stops a member mid-turn and tells it why. Any member
// may: a teammate heading somewhere already ruled out shouldn't wait on the
// lead. The reason is required, since an agent stopped and told nothing
// simply resumes.
func (a *App) interruptOrchestratorMember(orchestratorID, memberID, bySession, reason string) (config.OrchestratorMemberMeta, error) {
	reason = strings.TrimSpace(reason)
	if reason == "" {
		return config.OrchestratorMemberMeta{}, orchestratorFail("Need a reason: it is all they are told.")
	}
	seats := a.orchestratorSeats(orchestratorID)
	target, ok := seatBySession(seats, memberID)
	if !ok {
		return config.OrchestratorMemberMeta{}, orchestratorFail("No such member on this team. Use team_roster to see who is.")
	}
	if target.SessionID == bySession {
		return config.OrchestratorMemberMeta{}, orchestratorFail("You cannot interrupt yourself. Just stop and do the other thing.")
	}
	if target.State == "dismissed" {
		return config.OrchestratorMemberMeta{}, orchestratorFailf("%s has already been released.", memberLabel(target))
	}
	by, _ := seatBySession(seats, bySession)
	_ = a.interruptAgent(target.SessionID)
	if target.State == "blocked" {
		a.setSeatState(orchestratorID, target.SessionID, orchestrators.MemberActive)
	}
	body := "Stopped you mid-turn. " + reason
	a.logOrchestrator(orchestratorID, orchestrators.MessageKindNote, &by, &target, body, nil)
	a.tellMember(orchestratorID, target.SessionID, orchestrators.FormatOrchestratorMessage("interrupt", by.Role, by.Name, reason, nil))
	if a.app != nil {
		a.emit("orchestrators:changed")
	}
	return target, nil
}

// releaseOrchestratorMember ends a member's agent for good. Its session stays,
// read-only, so what it did can still be read until the orchestrator is deleted.
func (a *App) releaseOrchestratorMember(orchestratorID, memberID, bySession, reason string) error {
	seats := a.orchestratorSeats(orchestratorID)
	target, ok := seatBySession(seats, memberID)
	if !ok {
		return orchestratorFail("No such member on this team.")
	}
	if isLeadSeat(target) {
		return orchestratorFail("The lead cannot be dismissed.")
	}
	if target.State == "dismissed" {
		return nil
	}
	a.updateSeat(orchestratorID, target.SessionID, func(m *config.OrchestratorMemberMeta) {
		m.State = "dismissed"
		m.DismissedAt = time.Now().UnixMilli()
	})
	a.dismissMemberSession(target.SessionID)
	reason = strings.TrimSpace(reason)
	suffix := ""
	if reason != "" {
		suffix = " " + reason
	}
	by, hasBy := seatBySession(seats, bySession)
	var from *config.OrchestratorMemberMeta
	if hasBy {
		from = &by
	}
	a.logOrchestrator(orchestratorID, orchestrators.MessageKindDismiss, from, &target, memberLabel(target)+" was released."+suffix, nil)
	// The lead's picture of the team has to stay true when someone else
	// changes it.
	if lead, ok := leadSeat(seats); ok && hasBy && by.SessionID != lead.SessionID {
		a.tellSeat(orchestratorID, orchestrators.MessageKindNote, &by, lead, "I released "+memberLabel(target)+"."+suffix)
	}
	if a.app != nil {
		a.emit("orchestrators:changed")
		a.emit("sessions:changed")
	}
	return nil
}

// ── finishing, cancelling, archiving ────────────────────────────────────────

// teamFinishRefusal says why an orchestrator may not finish yet, or "".
func (a *App) teamFinishRefusal(orchestratorID string) string {
	seats := a.orchestratorSeats(orchestratorID)
	roles := map[string]bool{}
	for _, m := range seats {
		roles[m.Role] = true
	}
	if len(roles) < orchestrators.MinRoles {
		return fmt.Sprintf("This team still has only %d role on it. Hire at least one teammate before finishing: that is what makes it a team rather than a single session.", len(roles))
	}
	if gap := orchestrators.OutstandingSkillReport(seatSkills(seats)); gap != "" {
		return gap + "\n\nEither have them invoke what their role requires, or say in your summary why it did not apply, then call team_finish again."
	}
	return ""
}

func (a *App) finishOrchestrator(orchestratorID, bySession, summary string) (int, error) {
	summary = strings.TrimSpace(summary)
	if summary == "" {
		return 0, orchestratorFail("Need a summary.")
	}
	if _, ok := a.orchestratorMeta(orchestratorID); !ok {
		return 0, orchestratorFail("Orchestrator not found.")
	}
	if why := a.teamFinishRefusal(orchestratorID); why != "" {
		return 0, orchestratorFail(why)
	}
	released := 0
	for _, m := range a.orchestratorSeats(orchestratorID) {
		if isLeadSeat(m) || m.State == "dismissed" || m.SessionID == bySession {
			continue
		}
		if a.releaseOrchestratorMember(orchestratorID, m.SessionID, bySession, "") == nil {
			released++
		}
	}
	var ids []string
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Orchestrators {
			if cfg.Orchestrators[i].ID == orchestratorID {
				cfg.Orchestrators[i].Status = orchestrators.StatusDone
				cfg.Orchestrators[i].Summary = summary
				cfg.Orchestrators[i].EndedAt = time.Now().UnixMilli()
			}
		}
		ids = a.rejectOpenGatesLocked(cfg, orchestratorID, "The orchestrator finished.")
	})
	a.releaseGateWaiters(ids, orchestrators.GateRejected, "The orchestrator finished.")
	a.announceOrchestratorDone(orchestratorID, summary)
	by, _ := seatBySession(a.orchestratorSeats(orchestratorID), bySession)
	a.logOrchestrator(orchestratorID, orchestrators.MessageKindResult, &by, nil, summary, nil)
	if a.app != nil {
		a.emit("orchestrators:changed")
		a.emit("sessions:changed")
	}
	return released, nil
}

// CancelOrchestrator stops an orchestrator's work. Members are released; the lead is kept,
// interrupted rather than closed, since it is the one session the user can
// pick the orchestrator back up with.
func (a *App) CancelOrchestrator(orchestratorID string) error {
	orchestratorID = strings.TrimSpace(orchestratorID)
	if err := a.guardUserTeam(orchestratorID); err != nil {
		return err
	}
	return a.cancelOrchestrator(orchestratorID, "")
}

func (a *App) cancelOrchestrator(orchestratorID, reason string) error {
	t, ok := a.orchestratorMeta(orchestratorID)
	if !ok {
		return fmt.Errorf("orchestrator not found")
	}
	if t.Status == orchestrators.StatusCancelled {
		return nil
	}
	if reason == "" {
		reason = "Cancelled by the user."
	}
	note := "The orchestrator was cancelled. Stop now."
	var ids []string
	_ = a.store.Update(func(cfg *config.AppConfig) {
		ids = a.rejectOpenGatesLocked(cfg, orchestratorID, note)
	})
	a.releaseGateWaiters(ids, orchestrators.GateRejected, note)
	a.gateSettled(orchestratorID)
	for _, m := range a.orchestratorSeats(orchestratorID) {
		if isLeadSeat(m) || m.State == "dismissed" {
			continue
		}
		_ = a.releaseOrchestratorMember(orchestratorID, m.SessionID, "", "Orchestrator cancelled.")
	}
	if lead, ok := leadSeat(a.orchestratorSeats(orchestratorID)); ok {
		_ = a.interruptAgent(lead.SessionID)
		if lead.State == "blocked" {
			a.setSeatState(orchestratorID, lead.SessionID, orchestrators.MemberActive)
		}
	}
	a.updateOrchestrator(orchestratorID, func(tm *config.OrchestratorMeta) {
		tm.Status = orchestrators.StatusCancelled
		tm.EndedAt = time.Now().UnixMilli()
		tm.EndedReason = reason
	})
	a.logOrchestrator(orchestratorID, orchestrators.MessageKindNote, nil, nil, reason, nil)
	if a.app != nil {
		a.emit("orchestrators:changed")
		a.emit("sessions:changed")
	}
	return nil
}

// SetOrchestratorArchived moves an orchestrator off the live list into Archived, or back. A
// orchestrator still at work is cancelled first: an archived orchestrator is a record.
func (a *App) SetOrchestratorArchived(orchestratorID string, archived bool) error {
	orchestratorID = strings.TrimSpace(orchestratorID)
	if err := a.guardUserTeam(orchestratorID); err != nil {
		return err
	}
	return a.setOrchestratorArchived(orchestratorID, archived, "Archived by the user.")
}

func (a *App) setOrchestratorArchived(orchestratorID string, archived bool, why string) error {
	t, ok := a.orchestratorMeta(orchestratorID)
	if !ok {
		return fmt.Errorf("orchestrator not found")
	}
	if archived && !orchestratorEnded(t.Status) {
		if err := a.cancelOrchestrator(orchestratorID, why); err != nil {
			return err
		}
	}
	a.updateOrchestrator(orchestratorID, func(tm *config.OrchestratorMeta) {
		if archived {
			tm.ArchivedAt = time.Now().UnixMilli()
		} else {
			tm.ArchivedAt = 0
		}
	})
	if a.app != nil {
		a.emit("orchestrators:changed")
	}
	return nil
}

// ── gates ───────────────────────────────────────────────────────────────────

type orchestratorGateAnswer struct {
	Decision string
	Note     string
}

type orchestratorGateWaiters struct {
	mu sync.Mutex
	m  map[string]chan orchestratorGateAnswer
}

func (w *orchestratorGateWaiters) add(id string) chan orchestratorGateAnswer {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.m == nil {
		w.m = map[string]chan orchestratorGateAnswer{}
	}
	ch := make(chan orchestratorGateAnswer, 1)
	w.m[id] = ch
	return ch
}

// take removes and returns a gate's waiter, if a tool call is holding it.
func (w *orchestratorGateWaiters) take(id string) (chan orchestratorGateAnswer, bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	ch, ok := w.m[id]
	delete(w.m, id)
	return ch, ok
}

// openGate is the approval an orchestrator has waited on longest.
func (a *App) openGate(orchestratorID string) (config.OrchestratorGateMeta, bool) {
	for _, g := range a.store.Get().OrchestratorGates {
		if g.OrchestratorID == orchestratorID && g.Decision == "" {
			return g, true
		}
	}
	return config.OrchestratorGateMeta{}, false
}

// releaseGateWaiters answers the tool calls held open on these gates.
func (a *App) releaseGateWaiters(ids []string, decision, note string) {
	for _, id := range ids {
		if ch, ok := a.gateWaiters.take(id); ok {
			ch <- orchestratorGateAnswer{Decision: decision, Note: note}
		}
	}
}

// awaitOrchestratorGate asks the user to approve going ahead and waits for the
// decision. An autonomous orchestrator answers at once, so one agent prompt works
// under both modes.
func (a *App) awaitOrchestratorGate(orchestratorID, sessionID, checkpoint, summary string) (config.OrchestratorGateMeta, orchestratorGateAnswer, error) {
	gate, err := a.RequestOrchestratorGate(orchestratorID, sessionID, checkpoint, summary)
	if err != nil {
		return gate, orchestratorGateAnswer{}, err
	}
	if gate.Decision != "" {
		return gate, orchestratorGateAnswer{Decision: gate.Decision, Note: gate.Note}, nil
	}
	ch := a.gateWaiters.add(gate.ID)
	a.announceGate(gate)
	timeout := a.gateTimeout
	if timeout <= 0 {
		timeout = orchestratorGateTimeout
	}
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case ans := <-ch:
		return gate, ans, nil
	case <-timer.C:
		if _, held := a.gateWaiters.take(gate.ID); held {
			_ = a.decideOrchestratorGate(gate.ID, orchestrators.GateRejected, "Timed out waiting for a decision.")
		}
		return gate, orchestratorGateAnswer{
			Decision: orchestrators.GateRejected,
			Note:     "Nobody answered in time. Do not proceed; report what you were about to do and stop.",
		}, nil
	}
}

// noteOrchestratorUserMessage puts a message the user typed straight into a member's
// chat on the team's record, beside what members said to each other.
func (a *App) noteOrchestratorUserMessage(sessionID, body string) {
	t, seat, ok := a.orchestratorSeat(sessionID)
	if !ok || seat.State == "dismissed" {
		return
	}
	a.logOrchestrator(t.ID, orchestrators.MessageKindUser, nil, &seat, body, nil)
	// Speaking to a paused orchestrator picks it up again.
	a.unpauseOrchestrator(t, "Resumed by the user.")
}

// unpauseOrchestrator has a paused orchestrator read as running again: someone on
// it went on.
func (a *App) unpauseOrchestrator(t config.OrchestratorMeta, note string) {
	if t.Status != orchestrators.StatusPaused {
		return
	}
	a.updateOrchestrator(t.ID, func(tm *config.OrchestratorMeta) { tm.Status = orchestrators.StatusActive })
	a.logOrchestrator(t.ID, orchestrators.MessageKindNote, nil, nil, note, nil)
	a.emit("orchestrators:changed")
}

// ── skills ──────────────────────────────────────────────────────────────────

func seatSkills(seats []config.OrchestratorMemberMeta) []orchestrators.SeatSkills {
	out := make([]orchestrators.SeatSkills, 0, len(seats))
	for _, m := range seats {
		out = append(out, orchestrators.SeatSkills{Label: memberLabel(m), Required: m.SkillsRequired, Seen: m.SkillsSeen})
	}
	return out
}

// noteSkillUse records a required skill a team member was seen using. Cheap
// for everything else: most calls aren't skills, and most sessions aren't on
// an orchestrator.
func (a *App) noteSkillUse(sessionID, skill string) {
	skill = strings.TrimSpace(skill)
	if skill == "" || a.store == nil {
		return
	}
	t, seat, ok := a.orchestratorSeat(sessionID)
	if !ok || len(seat.SkillsRequired) == 0 {
		return
	}
	required := orchestrators.MatchRequiredSkill(seat.SkillsRequired, skill)
	if required == "" || orchestrators.MatchRequiredSkill(seat.SkillsSeen, required) != "" {
		return
	}
	a.updateSeat(t.ID, sessionID, func(m *config.OrchestratorMemberMeta) {
		m.SkillsSeen = append(m.SkillsSeen, required)
	})
	if a.app != nil {
		a.emit("orchestrators:changed")
	}
}
