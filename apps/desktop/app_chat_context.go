package main

import (
	"os"
	"strings"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/managed"
	"qterm/internal/memory"
	"qterm/internal/notify"
	"qterm/internal/teams"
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

// teamSeat returns the team a session sits on, and its seat.
func (a *App) teamSeat(sessionID string) (config.TeamMeta, config.TeamMemberMeta, bool) {
	if a.store == nil || sessionID == "" {
		return config.TeamMeta{}, config.TeamMemberMeta{}, false
	}
	cfg := a.store.Get()
	for _, m := range cfg.TeamMembers {
		if m.SessionID != sessionID {
			continue
		}
		for _, t := range cfg.Teams {
			if t.ID == m.TeamID {
				return t, m, true
			}
		}
	}
	return config.TeamMeta{}, config.TeamMemberMeta{}, false
}

// runsUnattended: bots, their workers and team members act without asking.
func (a *App) runsUnattended(sessionID string) bool {
	if _, ok := a.botForOwnSession(sessionID); ok {
		return true
	}
	if _, _, ok := a.jobForSession(sessionID); ok {
		return true
	}
	_, _, ok := a.teamSeat(sessionID)
	return ok
}

// teamHarness lists the skills and docs the lead's agent can hand out.
func (a *App) teamHarness(meta config.SessionMeta) string {
	var skills teams.HarnessSkills
	skills.Project = teams.ListProjectSkills(meta.Cwd)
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
	return teams.Harness(skills, teams.ListDocs(meta.Cwd))
}

// seatReadOnly reports whether a session is a team seat whose role doesn't
// write. Bots and their workers keep their edit tools.
func (a *App) seatReadOnly(sessionID string) bool {
	_, seat, ok := a.teamSeat(sessionID)
	return ok && !a.seatWrites(seat)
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
	} else if team, seat, ok := a.teamSeat(meta.ID); ok {
		library := a.teamRoleLibrary()
		role, found := teams.FindRole(library, seat.RoleID)
		if !found {
			role, found = teams.FindRole(library, seat.Role)
		}
		if !found {
			role = teams.RoleSpec{Name: seat.Role, Label: seat.Role}
		}
		// The obligations a seat was hired under don't move under it.
		if len(seat.SkillsRequired) > 0 {
			role.RequiredSkills = seat.SkillsRequired
		}
		isLead := seat.Role == managed.LeadRoleName
		in := teams.PromptInput{
			Role: role, TeamTitle: team.Title, Brief: team.Brief, Charter: seat.Charter,
			Lead: isLead, ApprovalMode: team.ApprovalMode, Roster: a.teamAllowedRoles(team),
		}
		if isLead {
			in.Harness = a.teamHarness(meta)
		} else if boss, ok := seatBySession(a.teamSeats(team.ID), seat.ReportsTo); ok {
			in.ReportsTo = memberLabel(boss)
		}
		parts = append(parts, teams.Instructions(in))
	}
	if s := strings.TrimSpace(a.ResolveAgentInstructions(sessionAdapterID(meta.AdapterID, meta.AgentCLI))); s != "" {
		parts = append(parts, s)
	}
	parts = append(parts, chat.ChatViewGuide)
	return strings.Join(parts, "\n\n")
}

// loadChatHistory puts the session's earlier conversation ahead of its
// timeline, once. Concurrent callers wait on the same load.
func (a *App) loadChatHistory(sessionID string) {
	if a.chat == nil || sessionID == "" {
		return
	}
	a.historyMu.Lock()
	if a.historyDone == nil {
		a.historyDone = map[string]bool{}
		a.historyLoads = map[string]chan struct{}{}
	}
	if a.historyDone[sessionID] {
		a.historyMu.Unlock()
		return
	}
	if wait := a.historyLoads[sessionID]; wait != nil {
		a.historyMu.Unlock()
		<-wait
		return
	}
	meta, ok := a.sessionMeta(sessionID)
	var provider agentcli.ChatProvider
	if ok && meta.AgentSessionID != "" && a.chat.ItemCount(sessionID) == 0 {
		provider, ok = a.chatProvider(sessionAdapterID(meta.AdapterID, meta.AgentCLI))
	} else {
		ok = false
	}
	if !ok {
		a.historyDone[sessionID] = true
		a.historyMu.Unlock()
		return
	}
	done := make(chan struct{})
	a.historyLoads[sessionID] = done
	a.historyMu.Unlock()

	items, _ := provider.LoadChatHistory(a.chatCwd(meta), meta.AgentSessionID)
	if len(items) > 0 {
		a.chat.MergeHistory(sessionID, items)
	}

	a.historyMu.Lock()
	delete(a.historyLoads, sessionID)
	a.historyDone[sessionID] = true
	a.historyMu.Unlock()
	close(done)
}

// reloadChatHistory replaces the timeline with the agent's own record of the
// conversation (it may have gone on in the terminal).
func (a *App) reloadChatHistory(sessionID string) {
	if a.chat == nil {
		return
	}
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.AgentSessionID == "" {
		return
	}
	provider, ok := a.chatProvider(sessionAdapterID(meta.AdapterID, meta.AgentCLI))
	if !ok {
		return
	}
	items, _ := provider.LoadChatHistory(a.chatCwd(meta), meta.AgentSessionID)
	if len(items) > 0 {
		a.chat.ReplaceItems(sessionID, items)
	}
	a.historyMu.Lock()
	if a.historyDone == nil {
		a.historyDone = map[string]bool{}
		a.historyLoads = map[string]chan struct{}{}
	}
	a.historyDone[sessionID] = true
	a.historyMu.Unlock()
}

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
	text := "Needs your approval"
	a.markWaiting(sessionID, true)
	a.setAttentionText(sessionID, text)
	a.emit("hook:intent", agentcli.Intent{
		ID: "approval-" + sessionID, HookID: a.sessionAdapter(sessionID), SessionID: sessionID,
		Type: agentcli.IntentAnimate, Payload: map[string]any{"state": "action_required", "text": text},
	})
	a.noteBotApproval(sessionID, req.Title)
	a.announceApproval(sessionID, req)
	a.wakeBotBubbleForSession(sessionID)
	detail := strings.TrimSpace(req.Title)
	if detail == "" {
		detail = "Waiting for approval."
	}
	a.reportToFollowers(sessionID, bots.FollowNeedsInput, detail)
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
			a.announceApproval(sessionID, rest[0])
			return
		}
	}
	a.markWaiting(sessionID, false)
	a.clearAttentionText(sessionID)
	a.clearApprovalBanner(sessionID)
	a.clearBotChatNote(sessionID, "needs-you")
	state := "idle"
	if answered {
		state = "thinking"
	}
	a.emitAnswered(sessionID, state)
}

// emitAnswered moves a session on from waiting on the user, wherever they
// answered. Work alone doesn't clear that mark on a session they aren't in.
func (a *App) emitAnswered(sessionID, state string) {
	a.emit("hook:intent", agentcli.Intent{
		ID: "answered-" + sessionID, HookID: a.sessionAdapter(sessionID), SessionID: sessionID,
		Type: agentcli.IntentAnimate, Payload: map[string]any{"state": state, "answered": true},
	})
}

func (a *App) sessionAdapter(sessionID string) string {
	if meta, ok := a.sessionMeta(sessionID); ok {
		return sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	}
	return ""
}
