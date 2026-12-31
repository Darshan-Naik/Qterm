// Package managed resolves whose a session is and what the user may do to it.
//
// A bot's worker, what a bot keeps to itself in a project, and a team member
// that is not the lead are managed: their lifecycle belongs to the owner.
// Enforcement lives here (and in App call sites that consult it), not only in
// the UI. Nothing else works out whose a session is.
package managed

// LeadRoleName is the team-member role that is not managed (the user talks to it).
const LeadRoleName = "lead"

// Refusal is returned when a user action targets a managed session.
const Refusal = "This session is managed by its lead or bot."

// Kinds of manager.
const (
	KindBot          = "bot"
	KindOrchestrator = "orchestrator"
)

const memberDismissed = "dismissed"

// Manager describes who runs a session the user may only watch (or message).
type Manager struct {
	Kind           string `json:"kind"` // "bot" | "orchestrator"
	OwnerSessionID string `json:"ownerSessionId,omitempty"`
	OwnerName      string `json:"ownerName"`
	// ReadOnly: a bot's sessions and dismissed team members. Live team members may
	// still be messaged or stopped, but not closed, renamed, or re-homed.
	ReadOnly bool `json:"readOnly"`
}

// Bot is the slice of bot state managed needs.
type Bot struct {
	ID        string
	Name      string
	SessionID string
}

// BotJob links a worker session to its owning bot.
type BotJob struct {
	BotID     string
	SessionID string
}

// Orchestrator is the slice of orchestrator state managed needs.
type Orchestrator struct {
	ID            string
	Title         string
	LeadSessionID string
}

// OrchestratorMember links a session to an orchestrator.
type OrchestratorMember struct {
	OrchestratorID string
	SessionID      string
	Role           string
	State          string // "active" | "waiting" | "done" | "dismissed" | …
}

// Session is the slice of a session managed needs. Only one that started under
// another, or that a bot started in a project, says anything here.
type Session struct {
	ID       string
	ParentID string
	// RunBotID is the bot that started it in a project, and RunReadOnly whether
	// the bot keeps it to itself.
	RunBotID    string
	RunReadOnly bool
}

// State is the snapshot managed resolution reads.
type State struct {
	Bots                []Bot
	BotJobs             []BotJob
	Orchestrators       []Orchestrator
	OrchestratorMembers []OrchestratorMember
	Sessions            []Session
}

// Owners answers whose a session is, for one state.
type Owners struct {
	bots          map[string]Bot
	botSessions   map[string]Bot
	jobs          map[string]string // worker session → bot id
	orchestrators map[string]Orchestrator
	members       map[string]OrchestratorMember
	sessions      map[string]Session
}

// Resolve reads a state once, so each question after is a lookup.
func Resolve(state State) *Owners {
	o := &Owners{
		bots:          make(map[string]Bot, len(state.Bots)),
		botSessions:   make(map[string]Bot, len(state.Bots)),
		jobs:          make(map[string]string, len(state.BotJobs)),
		orchestrators: make(map[string]Orchestrator, len(state.Orchestrators)),
		members:       make(map[string]OrchestratorMember, len(state.OrchestratorMembers)),
		sessions:      make(map[string]Session, len(state.Sessions)),
	}
	for _, b := range state.Bots {
		o.bots[b.ID] = b
		if b.SessionID != "" {
			o.botSessions[b.SessionID] = b
		}
	}
	for _, j := range state.BotJobs {
		if j.SessionID != "" {
			o.jobs[j.SessionID] = j.BotID
		}
	}
	for _, t := range state.Orchestrators {
		o.orchestrators[t.ID] = t
	}
	for _, m := range state.OrchestratorMembers {
		if m.SessionID != "" {
			o.members[m.SessionID] = m
		}
	}
	for _, s := range state.Sessions {
		o.sessions[s.ID] = s
	}
	return o
}

// Keeper is the bot that has a session to itself: as a worker on one of its
// jobs, or as something it runs in a project. What such a session starts goes
// with it, a team with its lead. False for the user's own, one a bot handed over
// included.
func (o *Owners) Keeper(sessionID string) (Bot, bool) {
	id := sessionID
	if m, ok := o.members[sessionID]; ok && m.Role != LeadRoleName {
		if lead := o.orchestrators[m.OrchestratorID].LeadSessionID; lead != "" {
			id = lead
		}
	}
	for seen := map[string]bool{}; id != "" && !seen[id]; {
		seen[id] = true
		s := o.sessions[id]
		botID, worker := o.jobs[id]
		if !worker && s.RunReadOnly {
			botID = s.RunBotID
		}
		if botID != "" {
			b, ok := o.bots[botID]
			return b, ok
		}
		if s.RunBotID != "" {
			return Bot{}, false
		}
		id = s.ParentID
	}
	return Bot{}, false
}

// BotOf is the bot a session belongs to: its own conversation, or one it keeps.
// Such a session is listed, named and coloured by its bot whichever project it
// is about or runs in, and never among a project's.
func (o *Owners) BotOf(sessionID string) (Bot, bool) {
	if b, ok := o.botSessions[sessionID]; ok {
		return b, true
	}
	return o.Keeper(sessionID)
}

// KeeperOfTeam is the bot that keeps an orchestrator to itself.
func (o *Owners) KeeperOfTeam(orchestratorID string) (Bot, bool) {
	return o.Keeper(o.orchestrators[orchestratorID].LeadSessionID)
}

// Of returns who manages a session, or nil when the user owns it.
func (o *Owners) Of(sessionID string) *Manager {
	keeper, kept := o.Keeper(sessionID)
	if m, ok := o.members[sessionID]; ok && m.Role != LeadRoleName {
		if t, ok := o.orchestrators[m.OrchestratorID]; ok {
			return &Manager{
				Kind:           KindOrchestrator,
				OwnerSessionID: t.LeadSessionID,
				OwnerName:      t.Title + " · lead",
				ReadOnly:       kept || m.State == memberDismissed,
			}
		}
	}
	if !kept {
		return nil
	}
	return &Manager{Kind: KindBot, OwnerSessionID: keeper.SessionID, OwnerName: keeper.Name, ReadOnly: true}
}

// IsManaged reports whether a session has an owner other than the user.
func (o *Owners) IsManaged(sessionID string) bool { return o.Of(sessionID) != nil }

// IsReadOnly reports whether the user may only read the session.
func (o *Owners) IsReadOnly(sessionID string) bool {
	m := o.Of(sessionID)
	return m != nil && m.ReadOnly
}

// IsBotSession reports whether a session is a bot's own conversation (not
// managed, but not the user's to remove or re-home either).
func (o *Owners) IsBotSession(sessionID string) bool {
	_, ok := o.botSessions[sessionID]
	return ok
}

// Locked reports whether a session's lifecycle is somebody else's.
func (o *Owners) Locked(sessionID string) bool {
	return o.IsBotSession(sessionID) || o.IsManaged(sessionID)
}

// ViewLocked reports whether the session must stay in chat view: a team's and a
// bot's sessions, the ones the user types into included.
func (o *Owners) ViewLocked(sessionID string) bool {
	_, member := o.members[sessionID]
	return member || o.Locked(sessionID)
}
