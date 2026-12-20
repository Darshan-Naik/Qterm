package main

import (
	"fmt"
	"slices"
	"strings"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/managed"
	"qterm/internal/project"
	"qterm/internal/sessionlaunch"
)

// botFollowLimit caps how many sessions one bot follows.
const botFollowLimit = 30

// resolveCaller reads who sessionID is from app state. A bot's own session
// wins over everything else, then a bot job, then a team seat.
func resolveCaller(cfg config.AppConfig, sessionID string) (control.Caller, bool) {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return control.Caller{}, false
	}
	var meta *config.SessionMeta
	for i := range cfg.Sessions {
		if cfg.Sessions[i].ID == sessionID {
			meta = &cfg.Sessions[i]
			break
		}
	}
	if meta == nil {
		return control.Caller{}, false
	}
	c := control.Caller{
		SessionID: sessionID,
		ProjectID: normProjectID(meta.ProjectID),
		Role:      control.RoleSession,
		InChat:    sessionlaunch.NormalizeView(meta.View) == sessionlaunch.ViewChat,
	}
	for _, b := range cfg.Bots {
		if b.SessionID == sessionID {
			c.Role, c.BotID = control.RoleBot, b.ID
			return c, true
		}
	}
	for _, j := range cfg.BotJobs {
		if j.SessionID == sessionID {
			c.Role, c.BotID, c.JobID = control.RoleWorker, j.BotID, j.ID
			return c, true
		}
	}
	for _, t := range cfg.Orchestrators {
		if t.LeadSessionID == sessionID {
			c.Role, c.OrchestratorID = control.RoleLead, t.ID
			return c, true
		}
	}
	for _, m := range cfg.OrchestratorMembers {
		if m.SessionID != sessionID {
			continue
		}
		c.OrchestratorID = m.OrchestratorID
		c.Role = control.RoleMember
		if m.Role == managed.LeadRoleName {
			c.Role = control.RoleLead
		}
		return c, true
	}
	return c, true
}

// normProjectID folds the unbound spellings onto the Home project id.
func normProjectID(id string) string {
	id = strings.TrimSpace(id)
	if id == "" {
		return project.HomeID
	}
	return id
}

func (h *controlHost) Caller(sessionID string) (control.Caller, bool) {
	if h.app == nil || h.app.store == nil {
		return control.Caller{}, false
	}
	return resolveCaller(h.app.store.Get(), sessionID)
}

// caller resolves a session id that already passed RunTool's check.
func (h *controlHost) caller(sessionID string) control.Caller {
	c, ok := h.Caller(sessionID)
	if !ok {
		return control.Caller{SessionID: sessionID, Role: control.RoleSession}
	}
	return c
}

func botByID(cfg config.AppConfig, botID string) (config.BotMeta, bool) {
	for _, b := range cfg.Bots {
		if b.ID == botID {
			return b, true
		}
	}
	return config.BotMeta{}, false
}

func sessionByID(cfg config.AppConfig, id string) (config.SessionMeta, bool) {
	for _, s := range cfg.Sessions {
		if s.ID == id {
			return s, true
		}
	}
	return config.SessionMeta{}, false
}

// mayDrive decides whether caller may prompt, interrupt, rename or close
// target. A session someone else manages is that owner's alone.
func mayDrive(cfg config.AppConfig, c control.Caller, targetID string) error {
	target, ok := sessionByID(cfg, targetID)
	if !ok {
		return control.Fail(fmt.Sprintf("No session %q. Use list_sessions to see what there is.", targetID))
	}
	if targetID == c.SessionID {
		return nil
	}
	st := harnessStateOf(cfg)
	if mgr := managed.Of(st, targetID); mgr != nil {
		if mgr.OwnerSessionID == c.SessionID {
			return nil
		}
		return control.Fail(fmt.Sprintf("You cannot steer %q: it is managed by %s. Ask them instead.", target.Name, mgr.OwnerName))
	}
	// A bot steers only the sessions it follows: ones it started, or ones it
	// was pointed at. Anyone else may steer any session nobody manages.
	if c.Role != control.RoleBot {
		return nil
	}
	if target.ParentSessionID == c.SessionID {
		return nil
	}
	if b, ok := botByID(cfg, c.BotID); ok && slices.Contains(b.FollowedSessionIDs, targetID) {
		return nil
	}
	return control.Fail(fmt.Sprintf("You cannot steer %q: you do not follow it. Follow it with bot_follow_session first, and only if the user asked you to look after it.", target.Name))
}

// harnessStateOf is App.harnessState over a config snapshot already read.
func harnessStateOf(cfg config.AppConfig) managed.State {
	st := managed.State{
		Bots:                make([]managed.Bot, 0, len(cfg.Bots)),
		BotJobs:             make([]managed.BotJob, 0, len(cfg.BotJobs)),
		Orchestrators:       make([]managed.Orchestrator, 0, len(cfg.Orchestrators)),
		OrchestratorMembers: make([]managed.OrchestratorMember, 0, len(cfg.OrchestratorMembers)),
	}
	for _, b := range cfg.Bots {
		st.Bots = append(st.Bots, managed.Bot{ID: b.ID, Name: b.Name, SessionID: b.SessionID})
	}
	for _, j := range cfg.BotJobs {
		if j.SessionID != "" {
			st.BotJobs = append(st.BotJobs, managed.BotJob{BotID: j.BotID, SessionID: j.SessionID})
		}
	}
	for _, t := range cfg.Orchestrators {
		st.Orchestrators = append(st.Orchestrators, managed.Orchestrator{ID: t.ID, Title: t.Title, LeadSessionID: t.LeadSessionID})
	}
	for _, m := range cfg.OrchestratorMembers {
		st.OrchestratorMembers = append(st.OrchestratorMembers, managed.OrchestratorMember{
			OrchestratorID: m.OrchestratorID, SessionID: m.SessionID, Role: m.Role, State: m.State,
		})
	}
	return st
}

// callerBot is the caller's own bot, refusing anyone else and any botId naming
// a different bot.
func callerBot(cfg config.AppConfig, c control.Caller, requestedBotID string) (config.BotMeta, error) {
	if c.Role != control.RoleBot {
		return config.BotMeta{}, control.Fail("Only a bot can do that.")
	}
	if requestedBotID != "" && requestedBotID != c.BotID {
		return config.BotMeta{}, control.Fail("A bot can only act for itself.")
	}
	b, ok := botByID(cfg, c.BotID)
	if !ok {
		return config.BotMeta{}, control.Fail("That bot no longer exists.")
	}
	return b, nil
}

// botMayFollow decides whether bot b may start following targetID: an agent
// session of the user's own, under the follow limit.
func botMayFollow(cfg config.AppConfig, b config.BotMeta, targetID string) error {
	target, ok := sessionByID(cfg, targetID)
	if !ok {
		return control.Fail(fmt.Sprintf("No session %q. Use list_sessions to see what there is.", targetID))
	}
	if slices.Contains(b.FollowedSessionIDs, targetID) {
		return nil
	}
	st := harnessStateOf(cfg)
	if targetID == b.SessionID || managed.IsBotSession(st, targetID) || managed.IsManaged(st, targetID) || target.Kind != sessionlaunch.KindAgent {
		return control.Fail("That is not a session a bot can follow: it must be an agent session of the user's own.")
	}
	live := 0
	for _, id := range b.FollowedSessionIDs {
		if _, ok := sessionByID(cfg, id); ok {
			live++
		}
	}
	if live >= botFollowLimit {
		return control.Fail(fmt.Sprintf("You already follow %d sessions, which is the limit. Stop following some first.", live))
	}
	return nil
}

// botMayAttach decides whether bot b may make targetID one of its workers.
// Attaching locks the session to the bot, so only a session the bot started
// itself qualifies, never one of the user's.
func botMayAttach(cfg config.AppConfig, b config.BotMeta, targetID string) error {
	target, ok := sessionByID(cfg, targetID)
	if !ok {
		return control.Fail(fmt.Sprintf("No session %q. Use list_sessions to see what there is.", targetID))
	}
	if target.ParentSessionID != b.SessionID {
		return control.Fail(fmt.Sprintf("You cannot attach %q: only a session you started can become your worker.", target.Name))
	}
	st := harnessStateOf(cfg)
	if managed.IsManaged(st, targetID) || managed.IsBotSession(st, targetID) {
		return control.Fail(fmt.Sprintf("You cannot attach %q: it already has an owner.", target.Name))
	}
	for _, m := range cfg.OrchestratorMembers {
		if m.SessionID == targetID {
			return control.Fail(fmt.Sprintf("You cannot attach %q: it is on a team.", target.Name))
		}
	}
	return nil
}

// jobOfBot returns jobID when it belongs to bot b.
func jobOfBot(cfg config.AppConfig, b config.BotMeta, jobID string) (config.BotJobMeta, error) {
	for _, j := range cfg.BotJobs {
		if j.ID != jobID {
			continue
		}
		if j.BotID != b.ID {
			return config.BotJobMeta{}, control.Fail("That job belongs to another bot.")
		}
		return j, nil
	}
	return config.BotJobMeta{}, control.Fail("No such job. Use list_bot_jobs to see yours.")
}
