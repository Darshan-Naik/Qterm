package main

import (
	"os"
	"path/filepath"
	"slices"
	"strings"

	"qterm/internal/activity"
	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/agentpick"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/managed"
	"qterm/internal/memory"
	"qterm/internal/notify"
	"qterm/internal/orchestrators"
)

// What a chat connection starts with: where it runs, its standing
// instructions, and the conversation it continues.

func (a *App) botForOwnSession(sessionID string) (config.BotMeta, bool) {
	if a.store == nil || sessionID == "" {
		return config.BotMeta{}, false
	}
	for _, b := range a.store.Get().Bots {
		if b.SessionID == sessionID {
			return b, true
		}
	}
	return config.BotMeta{}, false
}

// jobForSession returns the job a worker session runs, and its bot.
func (a *App) jobForSession(sessionID string) (config.BotJobMeta, config.BotMeta, bool) {
	if a.store == nil || sessionID == "" {
		return config.BotJobMeta{}, config.BotMeta{}, false
	}
	cfg := a.store.Get()
	for _, j := range cfg.BotJobs {
		if j.SessionID != sessionID {
			continue
		}
		for _, b := range cfg.Bots {
			if b.ID == j.BotID {
				return j, b, true
			}
		}
	}
	return config.BotJobMeta{}, config.BotMeta{}, false
}

// orchestratorSeat returns the orchestrator a session sits on, and its seat.
func (a *App) orchestratorSeat(sessionID string) (config.OrchestratorMeta, config.OrchestratorMemberMeta, bool) {
	if a.store == nil || sessionID == "" {
		return config.OrchestratorMeta{}, config.OrchestratorMemberMeta{}, false
	}
	cfg := a.store.Get()
	for _, m := range cfg.OrchestratorMembers {
		if m.SessionID != sessionID {
			continue
		}
		for _, t := range cfg.Orchestrators {
			if t.ID == m.OrchestratorID {
				return t, m, true
			}
		}
	}
	return config.OrchestratorMeta{}, config.OrchestratorMemberMeta{}, false
}

// runsUnattended: bots, their workers and team members act without asking.
func (a *App) runsUnattended(sessionID string) bool {
	if _, ok := a.botForOwnSession(sessionID); ok {
		return true
	}
	if _, _, ok := a.jobForSession(sessionID); ok {
		return true
	}
	_, _, ok := a.orchestratorSeat(sessionID)
	return ok
}

// orchestratorHarness lists the skills and docs the lead's agent can hand out.
func (a *App) orchestratorHarness(meta config.SessionMeta) string {
	var skills orchestrators.HarnessSkills
	skills.Project = orchestrators.ListProjectSkills(meta.Cwd)
	if items, err := agentcli.ListTools(sessionAdapterID(meta.AdapterID, meta.AgentCLI)); err == nil {
		for _, it := range items {
			if !it.Enabled || it.Available {
				continue
			}
			switch it.Kind {
			case core.ToolKindSkill:
				skills.Global = append(skills.Global, it.Name)
			case core.ToolKindPlugin:
				for _, sk := range it.Skills {
					skills.Plugins = append(skills.Plugins, it.Name+":"+sk.Name)
				}
			}
		}
	}
	return orchestrators.Harness(skills, orchestrators.ListDocs(meta.Cwd))
}

// seatReadOnly reports whether a session is a team seat whose role doesn't
// write. Bots and their workers keep their edit tools.
func (a *App) seatReadOnly(sessionID string) bool {
	_, seat, ok := a.orchestratorSeat(sessionID)
	return ok && !a.seatWrites(seat)
}

// seatRole is the role a seat was hired into, as the library has it now.
func (a *App) seatRole(seat config.OrchestratorMemberMeta) orchestrators.RoleSpec {
	library := a.orchestratorRoleLibrary()
	for _, id := range []string{seat.RoleID, seat.Role} {
		if role, ok := orchestrators.FindRole(library, id); ok {
			return role
		}
	}
	return orchestrators.RoleSpec{Name: seat.Role, Label: seat.Role}
}

// seatReadDirs are the folders a seat's role is told to read first that lie
// outside where it works, so opening them doesn't stop it to ask.
func (a *App) seatReadDirs(sessionID, cwd string) []string {
	_, seat, ok := a.orchestratorSeat(sessionID)
	if !ok {
		return nil
	}
	var out []string
	for _, r := range orchestrators.CleanStringList(a.seatRole(seat).Resources) {
		dir := core.ExpandHome(r)
		if !filepath.IsAbs(dir) {
			dir = filepath.Join(cwd, dir)
		}
		if dir = filepath.Clean(dir); isDir(dir) && !sessionContainsPath(cwd, dir) && !slices.Contains(out, dir) {
			out = append(out, dir)
		}
	}
	return out
}

// chatCwd is where the session's agent runs. A bot runs in its own folder so
// it can read its memory file.
func (a *App) chatCwd(meta config.SessionMeta) string {
	if bot, ok := a.botForOwnSession(meta.ID); ok && a.store != nil {
		dir := memory.BotDir(a.store.DataDir(), bot.ID)
		if err := os.MkdirAll(dir, 0o755); err == nil {
			return dir
		}
	}
	return meta.Cwd
}

// chatInstructions is the session's standing brief: its role as a bot, a
// bot's worker or a team seat, then the user's own standing instructions.
func (a *App) chatInstructions(meta config.SessionMeta) string {
	var parts []string
	if bot, ok := a.botForOwnSession(meta.ID); ok {
		mem, path := "", ""
		var notes []bots.NoteSummary
		if a.store != nil {
			mem, _ = memory.ReadBot(a.store.DataDir(), bot.ID)
			path = memory.BotMemoryPath(a.store.DataDir(), bot.ID)
			for _, n := range memory.ListBotNotes(a.store.DataDir(), bot.ID) {
				notes = append(notes, bots.NoteSummary{Name: n.Name, Path: n.Path, FirstLine: n.FirstLine})
			}
		}
		parts = append(parts, bots.InstructionsWithNotes(bot.Name, bot.Purpose, bot.Soul, path, mem, notes))
	} else if job, bot, ok := a.jobForSession(meta.ID); ok {
		parts = append(parts, bots.WorkerInstructions(bot.Name, bot.Soul, job.Title))
	} else if orchestrator, seat, ok := a.orchestratorSeat(meta.ID); ok {
		role := a.seatRole(seat)
		// The obligations a seat was hired under don't move under it.
		if len(seat.SkillsRequired) > 0 {
			role.RequiredSkills = seat.SkillsRequired
		}
		isLead := seat.Role == managed.LeadRoleName
		in := orchestrators.PromptInput{
			Role: role, OrchestratorTitle: orchestrator.Title, Brief: orchestrator.Brief, Charter: seat.Charter,
			Lead: isLead, ApprovalMode: orchestrator.ApprovalMode, Roster: a.orchestratorAllowedRoles(orchestrator),
		}
		if isLead {
			in.Harness = a.orchestratorHarness(meta)
			in.Agents = agentpick.Options(a.workAgents(a.canJoinTeam), a.health())
		} else if boss, ok := seatBySession(a.orchestratorSeats(orchestrator.ID), seat.ReportsTo); ok {
			in.ReportsTo = memberLabel(boss)
		}
		parts = append(parts, orchestrators.Instructions(in))
	}
	if s := strings.TrimSpace(a.ResolveAgentInstructions(sessionAdapterID(meta.AdapterID, meta.AgentCLI))); s != "" {
		parts = append(parts, s)
	}
	parts = append(parts, chat.ChatViewGuide)
	return strings.Join(parts, "\n\n")
}

// forgetHistory has the session's conversation read again when it is next
// needed.
func (a *App) forgetHistory(sessionID string) {
	a.historyMu.Lock()
	delete(a.historyDone, sessionID)
	a.historyMu.Unlock()
}

// approvalAdded records a pending approval and asks for the user's attention.
func (a *App) approvalAdded(sessionID string, req chat.Approval) {
	if a.chat != nil {
		a.chat.AddApproval(sessionID, req)
	}
	a.emit("chat:approval", map[string]any{"sessionId": sessionID, "approval": req})
	a.noteBlockedOn(sessionID, req)
	a.noteBotApproval(sessionID, req.Title)
	a.announceApproval(sessionID, req)
	a.wakeBotBubbleForSession(sessionID)
}

// noteBlockedOn has the session read as stopped on an approval: the one that
// has waited longest, when there are more.
func (a *App) noteBlockedOn(sessionID string, req chat.Approval) {
	if a.chat != nil {
		if waiting := a.chat.Approvals(sessionID); len(waiting) > 0 {
			req = waiting[0]
		}
	}
	a.activity.Apply(sessionID, activity.Event{Kind: activity.Blocked, Notice: titleOr(req.Title, "Needs your approval")})
}

// announceApproval tells the user an agent is stopped on an approval.
func (a *App) announceApproval(sessionID string, req chat.Approval) {
	// A plain permission can be answered on the spot; a plan, a question or a
	// form needs the app.
	answerable := ""
	if req.Plan == nil && req.Form == nil && len(req.Questions) == 0 {
		answerable = req.ID
	}
	a.notifyNews(sessionNews{
		kind: notify.KindNeedsInput, sessionID: sessionID, suffix: "needs your approval",
		body: titleOr(req.Title, "The agent needs your approval."), approval: true, approvalID: answerable,
	})
}

// approvalSettled drops an answered or aborted approval; the attention mark
// goes when nothing is left pending.
func (a *App) approvalSettled(sessionID, approvalID string, answered bool) {
	if a.chat != nil {
		a.chat.RemoveApproval(sessionID, approvalID)
		if rest := a.chat.Approvals(sessionID); len(rest) > 0 {
			// What was shown may be the one just answered: show the next.
			a.clearApprovalBanner(sessionID)
			a.noteBlockedOn(sessionID, rest[0])
			a.announceApproval(sessionID, rest[0])
			return
		}
	}
	a.activity.Apply(sessionID, activity.Event{Kind: activity.Answered})
	a.clearApprovalBanner(sessionID)
	a.clearBotChatNote(sessionID, "needs-you")
}

func (a *App) sessionAdapter(sessionID string) string {
	if meta, ok := a.sessionMeta(sessionID); ok {
		return sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	}
	return ""
}
