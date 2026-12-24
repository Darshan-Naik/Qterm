package main

import (
	"fmt"
	"strings"
	"sync"
	"time"

	"qterm/internal/config"
	"qterm/internal/managed"
	"qterm/internal/sessionlaunch"
	"qterm/internal/teams"
)

// A team's lifecycle: hiring, releasing, interrupting, gates, finishing and
// cancelling. The control tools are an authorisation shell over these; every
// rule about what a team may do lives here, and every event lands on the
// team's coordination log.

// teamGateTimeout is how long a gate holds a member's tool call open. Long,
// since a human stepping away is normal, but not unbounded.
const teamGateTimeout = 6 * time.Hour

// teamFail is a refusal written for the agent that will read it.
type teamFail string

func (e teamFail) Error() string { return string(e) }

func teamFailf(format string, args ...any) error { return teamFail(fmt.Sprintf(format, args...)) }

func teamEnded(status string) bool {
	return status == teams.StatusDone || status == teams.StatusCancelled
}

// teamRunning reports whether a team is still at work.
func (a *App) teamRunning(teamID string) bool {
	t, ok := a.teamMeta(teamID)
	return ok && teams.Running(t.Status)
}

// noteMemberTurn keeps a member's place in its job in step with its agent.
func (a *App) noteMemberTurn(sessionID string, working, failed bool) {
	t, seat, ok := a.teamSeat(sessionID)
	if !ok {
		return
	}
	next := teams.AfterTurn(seat.State, working, failed, teams.AtGate(a.store.Get().TeamGates, t.ID, sessionID))
	if next == seat.State {
		return
	}
	a.updateSeat(t.ID, sessionID, func(m *config.TeamMemberMeta) { m.State = next })
	a.emit("teams:changed")
}

// startTeams pauses the teams whose agents went down with the last run.
func (a *App) startTeams() {
	var paused []string
	_ = a.store.Update(func(cfg *config.AppConfig) { paused = teams.PauseAtLaunch(cfg) })
	for _, id := range paused {
		a.logTeam(id, teams.MessageKindNote, nil, nil, "Paused: the app closed while the team was working.", nil)
	}
}

func isLeadSeat(m config.TeamMemberMeta) bool { return m.Role == managed.LeadRoleName }

// memberLabel is how a member is named on the record: "api middleware (builder)".
func memberLabel(m config.TeamMemberMeta) string {
	name := strings.TrimSpace(m.Name)
	if name == "" {
		return m.Role
	}
	if m.Role == "" || strings.EqualFold(name, m.Role) {
		return name
	}
	return name + " (" + m.Role + ")"
}

func (a *App) teamMeta(teamID string) (config.TeamMeta, bool) {
	if a.store == nil {
		return config.TeamMeta{}, false
	}
	for _, t := range a.store.Get().Teams {
		if t.ID == teamID {
			return t, true
		}
	}
	return config.TeamMeta{}, false
}

func (a *App) teamSeats(teamID string) []config.TeamMemberMeta {
	if a.store == nil {
		return nil
	}
	var out []config.TeamMemberMeta
	for _, m := range a.store.Get().TeamMembers {
		if m.TeamID == teamID {
			out = append(out, m)
		}
	}
	return out
}

func seatBySession(seats []config.TeamMemberMeta, sessionID string) (config.TeamMemberMeta, bool) {
	for _, m := range seats {
		if m.SessionID == sessionID {
			return m, true
		}
	}
	return config.TeamMemberMeta{}, false
}

func leadSeat(seats []config.TeamMemberMeta) (config.TeamMemberMeta, bool) {
	for _, m := range seats {
		if isLeadSeat(m) {
			return m, true
		}
	}
	return config.TeamMemberMeta{}, false
}

func (a *App) updateSeat(teamID, sessionID string, fn func(m *config.TeamMemberMeta)) {
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.TeamMembers {
			if cfg.TeamMembers[i].TeamID == teamID && cfg.TeamMembers[i].SessionID == sessionID {
				fn(&cfg.TeamMembers[i])
				return
			}
		}
	})
}

func (a *App) updateTeam(teamID string, fn func(t *config.TeamMeta)) {
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Teams {
			if cfg.Teams[i].ID == teamID {
				fn(&cfg.Teams[i])
				return
			}
		}
	})
}

// logTeam puts an event on the team's record. from/to may be empty (the
// user, or the app itself).
func (a *App) logTeam(teamID, kind string, from, to *config.TeamMemberMeta, body string, artifacts []string) {
	rec := teams.MessageRecord{TeamID: teamID, Kind: kind, Body: body, Artifacts: artifacts}
	if from != nil {
		rec.FromSessionID, rec.FromName = from.SessionID, from.Name
	}
	if to != nil {
		rec.ToSessionID, rec.ToName = to.SessionID, to.Name
	}
	a.recordTeamMessage(rec)
}

// tellMember delivers text to a member, unless it was released since: sending
// would start its agent again.
func (a *App) tellMember(teamID, sessionID, text string) {
	if seat, ok := seatBySession(a.teamSeats(teamID), sessionID); ok && seat.State == "dismissed" {
		return
	}
	_ = a.submitPrompt(sessionID, text)
}

// applyTeamChoices starts a member's chat on the team's model and effort,
// for this session only. They only mean something under the team's agent.
func (a *App) applyTeamChoices(t config.TeamMeta, sessionID, adapterID string) {
	if a.chat == nil || (t.Model == "" && t.Effort == "") {
		return
	}
	if t.AdapterID != "" && adapterID != t.AdapterID {
		return
	}
	a.chat.SyncMeta(sessionID, "", t.Model, t.Effort)
}

// seatWrites reports whether a seat may edit files: the flag it was hired
// with, or its role's for seats recorded before the flag was.
func (a *App) seatWrites(seat config.TeamMemberMeta) bool {
	if seat.Writes {
		return true
	}
	library := a.teamRoleLibrary()
	if r, ok := teams.FindRole(library, seat.RoleID); ok {
		return r.Writes
	}
	if r, ok := teams.FindRole(library, seat.Role); ok {
		return r.Writes
	}
	return false
}

// ── hiring ──────────────────────────────────────────────────────────────────

type teamHireInput struct {
	TeamID    string
	BySession string
	Role      string
	Title     string
	Charter   string
	ReportsTo string
	AdapterID string
}

// hireTeamMember adds a seat to a team and starts it on its charter. Any
// member may hire. Hiring after the team ended reopens it: the status records
// what happened, not what the lead may now be asked to do.
func (a *App) hireTeamMember(in teamHireInput) (config.TeamMemberMeta, error) {
	t, ok := a.teamMeta(in.TeamID)
	if !ok {
		return config.TeamMemberMeta{}, teamFail("That team no longer exists.")
	}
	seats := a.teamSeats(t.ID)
	hirer, _ := seatBySession(seats, in.BySession)
	charter := strings.TrimSpace(in.Charter)
	if charter == "" {
		return config.TeamMemberMeta{}, teamFail("Need a charter.")
	}

	allowed := a.teamAllowedRoles(t)
	var spec *teams.RoleSpec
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
			return config.TeamMemberMeta{}, teamFail("This team has no roles you can hire. Report this and finish.")
		}
		return config.TeamMemberMeta{}, teamFailf("There is no role called %q on this team. You may hire: %s.", wanted, strings.Join(names, ", "))
	}

	live := 0
	for _, m := range seats {
		if m.State != "dismissed" {
			live++
		}
	}
	if live >= teams.MaxMembers {
		return config.TeamMemberMeta{}, teamFailf("This team already has %d members, which is its limit. Dismiss someone with team_dismiss before hiring again.", live)
	}

	reportsTo := hirer
	if id := strings.TrimSpace(in.ReportsTo); id != "" {
		m, ok := seatBySession(seats, id)
		if !ok {
			return config.TeamMemberMeta{}, teamFail("reportsTo is not on this team. Use team_roster to see who is.")
		}
		if m.State == "dismissed" {
			return config.TeamMemberMeta{}, teamFailf("%s has already been released.", memberLabel(m))
		}
		reportsTo = m
	}

	if teamEnded(t.Status) {
		was := "closed"
		if t.Status == teams.StatusCancelled {
			was = "been cancelled"
		}
		a.updateTeam(t.ID, func(tm *config.TeamMeta) {
			tm.Status = teams.StatusActive
			tm.EndedAt = 0
			tm.EndedReason = ""
		})
		a.logTeam(t.ID, teams.MessageKindNote, nil, nil, "Reopened: hired again after the team had "+was+".", nil)
	}

	title := strings.TrimSpace(in.Title)
	if title == "" {
		title = spec.Label
	}
	adapterID := strings.TrimSpace(in.AdapterID)
	if adapterID == "" {
		adapterID = t.AdapterID
	}
	adapterID, err := a.crewAdapter(adapterID)
	if err != nil {
		return config.TeamMemberMeta{}, err
	}
	sess, err := a.createAgentSession(sessionlaunch.Spec{
		ProjectID: t.ProjectID,
		Cwd:       t.Cwd,
		Name:      title,
		NameFixed: true,
		AdapterID: adapterID,
		View:      sessionlaunch.ViewChat,
		ParentID:  t.LeadSessionID,
		CreatedBy: "team",
	})
	if err != nil {
		return config.TeamMemberMeta{}, err
	}
	// The seat is on record before anything starts its chat: the chat reads
	// its role, prompt and read-only flag from it.
	member := config.TeamMemberMeta{
		TeamID: t.ID, SessionID: sess.ID, Role: spec.Name, RoleID: spec.ID,
		Name: title, Charter: charter, ReportsTo: reportsTo.SessionID,
		Writes: spec.Writes, AdapterID: adapterID, State: "active",
		SkillsRequired: teams.CleanStringList(spec.RequiredSkills),
		HiredAt:        time.Now().UnixMilli(),
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		cfg.TeamMembers = append(cfg.TeamMembers, member)
	})
	a.applyTeamChoices(t, sess.ID, adapterID)
	var from *config.TeamMemberMeta
	if hirer.SessionID != "" {
		from = &hirer
	}
	a.logTeam(t.ID, teams.MessageKindHire, from, &member, "Hired as "+spec.Label+". "+charter, nil)

	// Anyone can hire, so the lead is told when someone else does; otherwise
	// it plans against a team it no longer knows the shape of.
	seats = a.teamSeats(t.ID)
	if lead, ok := leadSeat(seats); ok && hirer.SessionID != "" && hirer.SessionID != lead.SessionID {
		live := 0
		for _, m := range seats {
			if m.State != "dismissed" {
				live++
			}
		}
		body := fmt.Sprintf("I hired %s (%s): %s\n\nThey report to %s. Team is now %d members.", title, spec.Name, charter, memberLabel(reportsTo), live)
		a.logTeam(t.ID, teams.MessageKindNote, &hirer, &lead, body, nil)
		a.tellMember(t.ID, lead.SessionID, teams.FormatTeamMessage("note", hirer.Role, hirer.Name, body, nil))
	}

	fromRole, fromName := teams.LeadRoleName, t.Title+" · lead"
	if hirer.SessionID != "" {
		fromRole, fromName = hirer.Role, hirer.Name
	}
	a.tellMember(t.ID, sess.ID, teams.FormatTeamMessage("charter", fromRole, fromName, "Begin your charter.\n\n"+charter, nil))
	if a.app != nil {
		a.emit("teams:changed")
		a.emit("sessions:changed")
	}
	return member, nil
}

// ── interrupting and releasing ──────────────────────────────────────────────

// interruptTeamMember stops a member mid-turn and tells it why. Any member
// may: a teammate heading somewhere already ruled out shouldn't wait on the
// lead. The reason is required, since an agent stopped and told nothing
// simply resumes.
func (a *App) interruptTeamMember(teamID, memberID, bySession, reason string) (config.TeamMemberMeta, error) {
	reason = strings.TrimSpace(reason)
	if reason == "" {
		return config.TeamMemberMeta{}, teamFail("Need a reason: it is all they are told.")
	}
	seats := a.teamSeats(teamID)
	target, ok := seatBySession(seats, memberID)
	if !ok {
		return config.TeamMemberMeta{}, teamFail("No such member on this team. Use team_roster to see who is.")
	}
	if target.SessionID == bySession {
		return config.TeamMemberMeta{}, teamFail("You cannot interrupt yourself. Just stop and do the other thing.")
	}
	if target.State == "dismissed" {
		return config.TeamMemberMeta{}, teamFailf("%s has already been released.", memberLabel(target))
	}
	by, _ := seatBySession(seats, bySession)
	_ = a.interruptAgent(target.SessionID)
	if target.State == "blocked" {
		a.updateSeat(teamID, target.SessionID, func(m *config.TeamMemberMeta) { m.State = "active" })
	}
	body := "Stopped you mid-turn. " + reason
	a.logTeam(teamID, teams.MessageKindNote, &by, &target, body, nil)
	a.tellMember(teamID, target.SessionID, teams.FormatTeamMessage("interrupt", by.Role, by.Name, reason, nil))
	if a.app != nil {
		a.emit("teams:changed")
	}
	return target, nil
}

// releaseTeamMember ends a member's agent for good. Its session stays,
// read-only, so what it did can still be read until the team is deleted.
func (a *App) releaseTeamMember(teamID, memberID, bySession, reason string) error {
	seats := a.teamSeats(teamID)
	target, ok := seatBySession(seats, memberID)
	if !ok {
		return teamFail("No such member on this team.")
	}
	if isLeadSeat(target) {
		return teamFail("The team lead cannot be dismissed.")
	}
	if target.State == "dismissed" {
		return nil
	}
	a.updateSeat(teamID, target.SessionID, func(m *config.TeamMemberMeta) {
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
	var from *config.TeamMemberMeta
	if hasBy {
		from = &by
	}
	a.logTeam(teamID, teams.MessageKindDismiss, from, &target, memberLabel(target)+" was released."+suffix, nil)
	// The lead's picture of the team has to stay true when someone else
	// changes it.
	if lead, ok := leadSeat(seats); ok && hasBy && by.SessionID != lead.SessionID {
		body := "I released " + memberLabel(target) + "." + suffix
		a.logTeam(teamID, teams.MessageKindNote, &by, &lead, body, nil)
		a.tellMember(teamID, lead.SessionID, teams.FormatTeamMessage("note", by.Role, by.Name, body, nil))
	}
	if a.app != nil {
		a.emit("teams:changed")
		a.emit("sessions:changed")
	}
	return nil
}

// ── finishing, cancelling, archiving ────────────────────────────────────────

// teamFinishRefusal says why a team may not finish yet, or "".
func (a *App) teamFinishRefusal(teamID string) string {
	seats := a.teamSeats(teamID)
	roles := map[string]bool{}
	for _, m := range seats {
		roles[m.Role] = true
	}
	if len(roles) < teams.MinRoles {
		return fmt.Sprintf("This team still has only %d role on it. Hire at least one teammate before finishing: that is what makes it a team rather than a single session.", len(roles))
	}
	if gap := teams.OutstandingSkillReport(seatSkills(seats)); gap != "" {
		return gap + "\n\nEither have them invoke what their role requires, or say in your summary why it did not apply, then call team_finish again."
	}
	return ""
}

func (a *App) finishTeam(teamID, bySession, summary string) (int, error) {
	summary = strings.TrimSpace(summary)
	if summary == "" {
		return 0, teamFail("Need a summary.")
	}
	if _, ok := a.teamMeta(teamID); !ok {
		return 0, teamFail("Team not found.")
	}
	if why := a.teamFinishRefusal(teamID); why != "" {
		return 0, teamFail(why)
	}
	released := 0
	for _, m := range a.teamSeats(teamID) {
		if isLeadSeat(m) || m.State == "dismissed" || m.SessionID == bySession {
			continue
		}
		if a.releaseTeamMember(teamID, m.SessionID, bySession, "") == nil {
			released++
		}
	}
	var ids []string
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Teams {
			if cfg.Teams[i].ID == teamID {
				cfg.Teams[i].Status = teams.StatusDone
				cfg.Teams[i].Summary = summary
				cfg.Teams[i].EndedAt = time.Now().UnixMilli()
			}
		}
		ids = a.rejectOpenGatesLocked(cfg, teamID, "The team finished.")
	})
	a.releaseGateWaiters(ids, teams.GateRejected, "The team finished.")
	by, _ := seatBySession(a.teamSeats(teamID), bySession)
	a.logTeam(teamID, teams.MessageKindResult, &by, nil, summary, nil)
	if a.app != nil {
		a.emit("teams:changed")
		a.emit("sessions:changed")
	}
	return released, nil
}

// CancelTeam stops a team's work. Members are released; the lead is kept,
// interrupted rather than closed, since it is the one session the user can
// pick the team back up with.
func (a *App) CancelTeam(teamID string) error {
	return a.cancelTeam(strings.TrimSpace(teamID), "")
}

func (a *App) cancelTeam(teamID, reason string) error {
	t, ok := a.teamMeta(teamID)
	if !ok {
		return fmt.Errorf("team not found")
	}
	if t.Status == teams.StatusCancelled {
		return nil
	}
	if reason == "" {
		reason = "Cancelled by the user."
	}
	note := "The team was cancelled. Stop now."
	var ids []string
	_ = a.store.Update(func(cfg *config.AppConfig) {
		ids = a.rejectOpenGatesLocked(cfg, teamID, note)
	})
	a.releaseGateWaiters(ids, teams.GateRejected, note)
	for _, m := range a.teamSeats(teamID) {
		if isLeadSeat(m) || m.State == "dismissed" {
			continue
		}
		_ = a.releaseTeamMember(teamID, m.SessionID, "", "Team cancelled.")
	}
	if lead, ok := leadSeat(a.teamSeats(teamID)); ok {
		_ = a.interruptAgent(lead.SessionID)
		if lead.State == "blocked" {
			a.updateSeat(teamID, lead.SessionID, func(m *config.TeamMemberMeta) { m.State = "active" })
		}
	}
	a.updateTeam(teamID, func(tm *config.TeamMeta) {
		tm.Status = teams.StatusCancelled
		tm.EndedAt = time.Now().UnixMilli()
		tm.EndedReason = reason
	})
	a.logTeam(teamID, teams.MessageKindNote, nil, nil, reason, nil)
	if a.app != nil {
		a.emit("teams:changed")
		a.emit("sessions:changed")
	}
	return nil
}

// SetTeamArchived moves a team off the live list into Archived, or back. A
// team still at work is cancelled first: an archived team is a record.
func (a *App) SetTeamArchived(teamID string, archived bool) error {
	teamID = strings.TrimSpace(teamID)
	t, ok := a.teamMeta(teamID)
	if !ok {
		return fmt.Errorf("team not found")
	}
	if archived && !teamEnded(t.Status) {
		if err := a.cancelTeam(teamID, "Archived by the user."); err != nil {
			return err
		}
	}
	a.updateTeam(teamID, func(tm *config.TeamMeta) {
		if archived {
			tm.ArchivedAt = time.Now().UnixMilli()
		} else {
			tm.ArchivedAt = 0
		}
	})
	if a.app != nil {
		a.emit("teams:changed")
	}
	return nil
}

// ── gates ───────────────────────────────────────────────────────────────────

type teamGateAnswer struct {
	Decision string
	Note     string
}

type teamGateWaiters struct {
	mu sync.Mutex
	m  map[string]chan teamGateAnswer
}

func (w *teamGateWaiters) add(id string) chan teamGateAnswer {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.m == nil {
		w.m = map[string]chan teamGateAnswer{}
	}
	ch := make(chan teamGateAnswer, 1)
	w.m[id] = ch
	return ch
}

// take removes and returns a gate's waiter, if a tool call is holding it.
func (w *teamGateWaiters) take(id string) (chan teamGateAnswer, bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	ch, ok := w.m[id]
	delete(w.m, id)
	return ch, ok
}

// releaseGateWaiters answers the tool calls held open on these gates.
func (a *App) releaseGateWaiters(ids []string, decision, note string) {
	for _, id := range ids {
		if ch, ok := a.gateWaiters.take(id); ok {
			ch <- teamGateAnswer{Decision: decision, Note: note}
		}
	}
}

// awaitTeamGate asks the user to approve going ahead and waits for the
// decision. An autonomous team answers at once, so one agent prompt works
// under both modes.
func (a *App) awaitTeamGate(teamID, sessionID, checkpoint, summary string) (config.TeamGateMeta, teamGateAnswer, error) {
	gate, err := a.RequestTeamGate(teamID, sessionID, checkpoint, summary)
	if err != nil {
		return gate, teamGateAnswer{}, err
	}
	if gate.Decision != "" {
		return gate, teamGateAnswer{Decision: gate.Decision, Note: gate.Note}, nil
	}
	ch := a.gateWaiters.add(gate.ID)
	timeout := a.gateTimeout
	if timeout <= 0 {
		timeout = teamGateTimeout
	}
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case ans := <-ch:
		return gate, ans, nil
	case <-timer.C:
		if _, held := a.gateWaiters.take(gate.ID); held {
			_ = a.decideTeamGate(gate.ID, teams.GateRejected, "Timed out waiting for a decision.")
		}
		return gate, teamGateAnswer{
			Decision: teams.GateRejected,
			Note:     "Nobody answered in time. Do not proceed; report what you were about to do and stop.",
		}, nil
	}
}

// noteTeamUserMessage puts a message the user typed straight into a member's
// chat on the team's record, beside what members said to each other.
func (a *App) noteTeamUserMessage(sessionID, body string) {
	t, seat, ok := a.teamSeat(sessionID)
	if !ok || seat.State == "dismissed" {
		return
	}
	a.logTeam(t.ID, teams.MessageKindUser, nil, &seat, body, nil)
	// Speaking to a paused team picks it up again.
	if t.Status == teams.StatusPaused {
		a.updateTeam(t.ID, func(tm *config.TeamMeta) { tm.Status = teams.StatusActive })
		a.logTeam(t.ID, teams.MessageKindNote, nil, nil, "Resumed by the user.", nil)
		a.emit("teams:changed")
	}
}

// ── skills ──────────────────────────────────────────────────────────────────

func seatSkills(seats []config.TeamMemberMeta) []teams.SeatSkills {
	out := make([]teams.SeatSkills, 0, len(seats))
	for _, m := range seats {
		out = append(out, teams.SeatSkills{Label: memberLabel(m), Required: m.SkillsRequired, Seen: m.SkillsSeen})
	}
	return out
}

// noteSkillUse records a required skill a team member was seen using. Cheap
// for everything else: most calls aren't skills, and most sessions aren't on
// a team.
func (a *App) noteSkillUse(sessionID, skill string) {
	skill = strings.TrimSpace(skill)
	if skill == "" || a.store == nil {
		return
	}
	t, seat, ok := a.teamSeat(sessionID)
	if !ok || len(seat.SkillsRequired) == 0 {
		return
	}
	required := teams.MatchRequiredSkill(seat.SkillsRequired, skill)
	if required == "" || teams.MatchRequiredSkill(seat.SkillsSeen, required) != "" {
		return
	}
	a.updateSeat(t.ID, sessionID, func(m *config.TeamMemberMeta) {
		m.SkillsSeen = append(m.SkillsSeen, required)
	})
	if a.app != nil {
		a.emit("teams:changed")
	}
}
