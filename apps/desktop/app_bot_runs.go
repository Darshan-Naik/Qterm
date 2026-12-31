package main

import (
	"fmt"
	"os"
	"slices"
	"strings"

	"qterm/internal/agentcli"
	"qterm/internal/agentpick"
	"qterm/internal/bots"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/managed"
	"qterm/internal/memory"
	"qterm/internal/orchestrators"
	"qterm/internal/sessionlaunch"
)

// Runs: what a bot has going in a project itself, or in a worktree of one, where
// a job stays in the bot's own folder. A session, or an orchestrator with its
// team. The bot keeps it read-only, or hands it to the user when it wants their
// hands on it, and can take it back: SessionMeta.BotRun says which, on the
// session itself or on the team's lead.

// botWorkDir is where every one of a bot's workers runs. Made if missing: an
// agent can't start without it, even if someone cleared the bot's folder since.
func (a *App) botWorkDir(botID string) (string, error) {
	dir := memory.BotWorkDir(a.store.DataDir(), botID)
	return dir, os.MkdirAll(dir, 0o755)
}

// carryConversation files a conversation under the folder its session runs in
// from now on. For the migrations: see config.CarryConversation.
func carryConversation(adapterID, from, to, conversationID string) bool {
	switch {
	case agentcli.ChatResumesAnywhere(adapterID):
		return true
	case !agentcli.CanRelocateHistory(adapterID):
		return false
	case agentcli.TranscriptPath(adapterID, from, conversationID) == "":
		// Nothing where it was: moved by a launch that then failed to save, or long
		// since cleared by the agent.
		return true
	}
	return agentcli.RelocateHistory(adapterID, from, to, conversationID) == nil
}

func init() { config.CarryConversation = carryConversation }

// keptBy is the bot that has a session to itself, "" for the user's own.
func (a *App) keptBy(sessionID string) string {
	if b, ok := a.owners().Keeper(sessionID); ok {
		return b.ID
	}
	return ""
}

type botRunInput struct {
	Bot      config.BotMeta
	Place    spawnPlace
	Name     string
	Prompt   string
	Pick     agentpick.Pick
	Team     bool
	ReadOnly bool
}

// startBotRun starts a session, or a whole team, for a bot in a project. The
// error is for the bot.
func (a *App) startBotRun(in botRunInput) (config.SessionMeta, error) {
	run := &config.BotRun{BotID: in.Bot.ID, ReadOnly: in.ReadOnly}
	if in.Team {
		o, err := a.createOrchestrator(CreateOrchestratorInput{
			ProjectID: in.Place.projectID, Cwd: in.Place.cwd, Title: in.Name, Brief: in.Prompt,
			AdapterID: in.Pick.AdapterID, Model: in.Pick.Model, Effort: in.Pick.Effort,
		}, run)
		if err != nil {
			return config.SessionMeta{}, err
		}
		_ = a.AddBotFollowedSession(in.Bot.ID, o.LeadSessionID)
		lead, _ := a.sessionMeta(o.LeadSessionID)
		return lead, nil
	}
	mode := ""
	if in.ReadOnly {
		// With nobody typing in it there is nobody to ask, so it decides for itself,
		// as a worker does. One made for the user starts as their own chats do.
		mode = chat.ModeAuto
		if err := a.exceedsMode(in.Pick.AdapterID, mode); err != nil {
			return config.SessionMeta{}, err
		}
	} else {
		mode = a.store.Get().ChatDefaults[in.Pick.AdapterID].PermissionMode
	}
	dto, err := a.createAgentSessionWarm(sessionlaunch.Spec{
		ProjectID: in.Place.projectID, Cwd: in.Place.cwd, Name: in.Name, NameFixed: true,
		AdapterID: in.Pick.AdapterID, View: sessionlaunch.ViewChat, CreatedBy: createdByAgent, BotRun: run,
	}, false)
	if err != nil {
		return config.SessionMeta{}, err
	}
	pick := a.withUsual(in.Pick)
	a.applyChatChoices(dto.ID, pick.Model, pick.Effort, mode)
	_ = a.AddBotFollowedSession(in.Bot.ID, dto.ID)
	go func() { _ = a.submitPrompt(dto.ID, in.Prompt) }()
	meta, _ := a.sessionMeta(dto.ID)
	return meta, nil
}

func (a *App) setBotRun(sessionID string, run *config.BotRun) {
	a.updateSessionMeta(sessionID, func(s *config.SessionMeta) { s.BotRun = run })
	a.emit("sessions:changed")
	a.emit("orchestrators:changed")
	a.emit("bots:changed")
}

// holdBotRun says who holds a run from here on: the bot, with the user reading,
// or the user.
func (a *App) holdBotRun(run config.SessionMeta, readOnly bool) error {
	if readOnly && !a.isChatView(run.ID) {
		return fmt.Errorf("It is open in a terminal now, which a bot can't hold. The user can switch it back to chat.")
	}
	a.setBotRun(run.ID, &config.BotRun{BotID: run.BotRun.BotID, ReadOnly: readOnly})
	// The bot hears of it either way, unless it had stopped following.
	_ = a.AddBotFollowedSession(run.BotRun.BotID, run.ID)
	return nil
}

func (a *App) botRunOf(sessionID string) (config.SessionMeta, config.BotMeta, error) {
	meta, ok := a.sessionMeta(strings.TrimSpace(sessionID))
	if !ok || meta.BotRun == nil {
		return meta, config.BotMeta{}, fmt.Errorf("That is not a session a bot started in a project.")
	}
	bot, ok := a.botByID(meta.BotRun.BotID)
	if !ok {
		return meta, bot, fmt.Errorf("That bot no longer exists.")
	}
	return meta, bot, nil
}

// SetBotRunAccess is the user taking over what a bot runs in a project, or giving
// it back.
func (a *App) SetBotRunAccess(sessionID string, readOnly bool) error {
	run, bot, err := a.botRunOf(sessionID)
	if err != nil || run.BotRun.ReadOnly == readOnly {
		return err
	}
	if err := a.holdBotRun(run, readOnly); err != nil {
		return err
	}
	kind, body := bots.FollowTakenOver, "It is theirs to type in now. Send it nothing unless they ask you to."
	if readOnly {
		kind, body = bots.FollowGivenBack, "It is yours to manage again, and read-only for the user."
	}
	a.tellBotOfSession(bot, run, kind, body)
	return nil
}

// StopBotRun is the user stopping what one is doing. It stays, and stays the
// bot's.
func (a *App) StopBotRun(sessionID string) error {
	run, bot, err := a.botRunOf(sessionID)
	if err != nil {
		return err
	}
	if o, ok := a.teamLedBy(run.ID); ok {
		_ = a.pauseOrchestrator(o.ID)
	} else {
		_ = a.interruptAgent(run.ID)
	}
	a.tellBotOfSession(bot, run, bots.FollowStopped, "The user stopped it where it was. Do not start it again unless they ask.")
	return nil
}

// stopBotRuns stops everything a bot keeps to itself that is at work.
func (a *App) stopBotRuns(botID string) {
	for _, s := range a.store.Get().Sessions {
		if s.Archived || s.BotRun == nil || s.BotRun.BotID != botID || !s.BotRun.ReadOnly {
			continue
		}
		o, team := a.teamLedBy(s.ID)
		if (team && o.Status == orchestrators.StatusActive) || a.activity.State(s.ID).Busy() {
			_ = a.StopBotRun(s.ID)
		}
	}
}

// teamLedBy is the orchestrator a session leads, if any.
func (a *App) teamLedBy(sessionID string) (config.OrchestratorMeta, bool) {
	o, seat, ok := a.orchestratorSeat(sessionID)
	return o, ok && isLeadSeat(seat)
}

// teamAtWork reports whether anyone but the lead is mid-turn.
func (a *App) teamAtWork(orchestratorID string) bool {
	return slices.ContainsFunc(a.orchestratorSeats(orchestratorID), func(m config.OrchestratorMemberMeta) bool {
		return !isLeadSeat(m) && m.State != orchestrators.MemberDismissed && a.activity.State(m.SessionID).Busy()
	})
}

// endBotSessions is a bot putting away runs whose purpose is over: all or none.
// They go to their project's Archived, and whoever opens one there again is the
// user. The user's own, one it handed over included, only when they asked.
func (a *App) endBotSessions(bot config.BotMeta, ids []string, userAsked bool) (int, error) {
	owners := a.owners()
	var runs []config.SessionMeta
	for _, id := range ids {
		id = strings.TrimSpace(id)
		s, ok := a.sessionMeta(id)
		if !ok {
			return 0, fmt.Errorf("No session %q. Use list_sessions to see what there is.", id)
		}
		if slices.ContainsFunc(runs, func(r config.SessionMeta) bool { return r.ID == id }) || s.Archived {
			continue
		}
		own := s.BotRun != nil && s.BotRun.BotID == bot.ID && s.BotRun.ReadOnly
		if !own && owners.Locked(id) {
			by := "another bot"
			if m := owners.Of(id); m != nil {
				by = m.OwnerName
			}
			return 0, fmt.Errorf("%q is not yours: it is run by %s.", s.Name, by)
		}
		if !own && !userAsked {
			return 0, fmt.Errorf("%q is the user's. Put it away only if they asked you to, with userAsked.", s.Name)
		}
		runs = append(runs, s)
	}
	for _, run := range runs {
		_ = a.RemoveBotFollowedSession(bot.ID, run.ID)
		if o, ok := a.teamLedBy(run.ID); ok {
			_ = a.setOrchestratorArchived(o.ID, true, "Put away by "+bot.Name+".")
			a.setBotRun(run.ID, nil)
			continue
		}
		a.setBotRun(run.ID, nil)
		a.closeACP(run.ID)
		a.leaveBotWorktree(bot, run)
		if meta, ok := a.sessionMeta(run.ID); ok {
			_ = a.archiveSession(meta)
		}
	}
	go a.sweepBotWorktrees(bot.ID)
	return len(runs), nil
}

// leaveBotWorktree files a session under its project first: a worktree the bot
// made is taken away once nothing is left in it, and what is archived has to be
// found without it.
func (a *App) leaveBotWorktree(bot config.BotMeta, run config.SessionMeta) {
	if !slices.Contains(bot.WorktreeIDs, run.Cwd) {
		return
	}
	p, ok := a.projects.Get(run.ProjectID)
	if !ok || !isDir(p.Path) {
		return
	}
	target := spawnPlace{projectID: run.ProjectID, cwd: p.Path}
	if run.AgentSessionID == "" || a.carryRecord(run, target) {
		a.rehomeSession(run.ID, target)
	}
}

// followable is a session a bot may follow: an agent session of the user's own,
// or what a bot started in a project, whoever holds it. A bot's conversation, its
// workers and a team's members have someone looking after them already.
func followable(owners *managed.Owners, meta config.SessionMeta) bool {
	return !meta.Archived && meta.Kind == sessionlaunch.KindAgent && !owners.IsBotSession(meta.ID) &&
		(meta.BotRun != nil || !owners.IsManaged(meta.ID))
}

// botRunMoved: something a bot keeps to itself in a project started, ended or
// stopped on the user, which the bot's face shows.
func (a *App) botRunMoved(sessionID string, blocked bool) {
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.BotRun == nil || !meta.BotRun.ReadOnly {
		return
	}
	if blocked {
		a.wakeBotBubble(meta.BotRun.BotID)
	}
	a.emit("bot-overlay:changed", meta.BotRun.BotID)
}
