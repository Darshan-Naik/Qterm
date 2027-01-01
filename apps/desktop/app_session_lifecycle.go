package main

import (
	"fmt"
	"strings"
	"time"

	"qterm/internal/config"
	ptymgr "qterm/internal/pty"
	"qterm/internal/sessionhandoff"
	"qterm/internal/sessionlaunch"
)

func (a *App) metaDTO(meta config.SessionMeta) SessionDTO {
	return SessionDTO{
		ID:              meta.ID,
		Name:            meta.Name,
		ProjectID:       meta.ProjectID,
		Cwd:             meta.Cwd,
		Pinned:          meta.Pinned,
		CreatedAt:       meta.CreatedAt,
		AgentCLI:        meta.AgentCLI,
		Kind:            meta.Kind,
		View:            meta.View,
		AdapterID:       meta.AdapterID,
		ParentSessionID: meta.ParentSessionID,
		CreatedBy:       meta.CreatedBy,
		BotID:           meta.BotID,
		BotRun:          meta.BotRun,
		KeptBy:          a.keptBy(meta.ID),
		Archived:        meta.Archived,
		ArchivedAt:      meta.ArchivedAt,
		SortOrder:       meta.SortOrder,
		ExtensionID:     meta.ExtensionID,
		Background:      meta.Background,
		Delegated:       meta.Delegated,
		LimitResume:     meta.LimitResume,
	}
}

// ListArchivedSessions returns sessions kept on disk without a live PTY.
func (a *App) ListArchivedSessions() []SessionDTO {
	if a.store == nil {
		return []SessionDTO{}
	}
	out := make([]SessionDTO, 0)
	for _, meta := range a.store.Get().Sessions {
		if meta.Archived {
			out = append(out, a.metaDTO(meta))
		}
	}
	return out
}

// ArchiveSession marks a live session archived and stops its PTY.
func (a *App) ArchiveSession(id string) error {
	id = strings.TrimSpace(id)
	if id == "" {
		return fmt.Errorf("session not found")
	}
	if err := a.guardUserLifecycle(id); err != nil {
		return err
	}
	meta, ok := a.sessionMeta(id)
	if !ok {
		return fmt.Errorf("session not found")
	}
	return a.archiveSession(meta)
}

// archiveSession is ArchiveSession for callers that already checked who may.
func (a *App) archiveSession(meta config.SessionMeta) error {
	if meta.Archived {
		return nil
	}
	id := meta.ID
	a.taskClosed(id)
	now := time.Now()
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == id {
				cfg.Sessions[i].Archived = true
				cfg.Sessions[i].ArchivedAt = now
				cfg.Sessions[i].Pinned = false
				return
			}
		}
	})
	a.clearAgentBindsForQterm(id)
	a.stopSession(id)
	// Drop leaves that pointed at this session from layouts (keep meta).
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for key, layout := range cfg.Layouts {
			cleaned, changed := pruneSessionFromLayout(layout, id)
			if changed {
				cfg.Layouts[key] = cleaned
			}
		}
	})
	if a.running() {
		a.emit("sessions:changed")
		a.emit("sessions:archived-changed")
	}
	return nil
}

// UnarchiveSession restores an archived session as a live PTY.
func (a *App) UnarchiveSession(id string) (SessionDTO, error) {
	id = strings.TrimSpace(id)
	if id == "" {
		return SessionDTO{}, fmt.Errorf("session not found")
	}
	meta, ok := a.sessionMeta(id)
	if !ok || !meta.Archived {
		return SessionDTO{}, fmt.Errorf("archived session not found")
	}
	if a.pty != nil {
		if _, live := a.pty.Get(id); live {
			_ = a.store.Update(func(cfg *config.AppConfig) {
				for i := range cfg.Sessions {
					if cfg.Sessions[i].ID == id {
						cfg.Sessions[i].Archived = false
						cfg.Sessions[i].ArchivedAt = time.Time{}
						cfg.Sessions[i].LastActiveAt = time.Now().UnixMilli()
						// Opened from the archive, a background run is the user's.
						cfg.Sessions[i].Background = false
						return
					}
				}
			})
			return a.sessionDTOFromID(id), nil
		}
	}
	cwd := a.usableCwd(meta.Cwd, meta.ProjectID)
	if err := a.openSessionPTY(meta, cwd); err != nil {
		return SessionDTO{}, err
	}
	_ = a.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Sessions {
			if cfg.Sessions[i].ID == id {
				cfg.Sessions[i].Archived = false
				cfg.Sessions[i].ArchivedAt = time.Time{}
				// Restored is the user's say-so: the idle clock starts again.
				cfg.Sessions[i].LastActiveAt = time.Now().UnixMilli()
				cfg.Sessions[i].Background = false
				cfg.Sessions[i].Cwd = cwd
				return
			}
		}
	})
	a.resumeSessionAgent(meta)
	if a.running() {
		a.emit("sessions:changed")
		a.emit("sessions:archived-changed")
	}
	return a.sessionDTOFromID(id), nil
}

// openSessionPTY gives a session on record its terminal back.
func (a *App) openSessionPTY(meta config.SessionMeta, cwd string) error {
	if a.scrollback != nil {
		a.scrollback.Load(meta.ID)
	}
	created := meta.CreatedAt
	if created.IsZero() {
		created = time.Now()
	}
	_, err := a.pty.Create(ptymgr.CreateOpts{
		ID:        meta.ID,
		Name:      meta.Name,
		ProjectID: meta.ProjectID,
		Cwd:       cwd,
		CreatedAt: created,
		Env:       a.terminalEnv(meta),
	})
	return err
}

// resumeSessionAgent has a reopened session carry on its agent's conversation.
func (a *App) resumeSessionAgent(meta config.SessionMeta) {
	if meta.AgentCLI != "" && meta.AgentSessionID != "" {
		a.bindAgentSession(meta.AgentSessionID, meta.ID)
		if meta.View != sessionlaunch.ViewChat {
			a.writeResumeCommand(meta.ID, meta.AgentCLI, meta.AgentSessionID)
		}
	}
	a.enqueueConnectNudgeChecks(meta.ID)
}

// DeleteArchivedSession permanently removes an archived session.
func (a *App) DeleteArchivedSession(id string) error {
	id = strings.TrimSpace(id)
	meta, ok := a.sessionMeta(id)
	if !ok || !meta.Archived {
		return fmt.Errorf("archived session not found")
	}
	a.removeSessionMeta(id)
	if a.running() {
		a.emit("sessions:changed")
		a.emit("sessions:archived-changed")
	}
	return nil
}

// EmptyArchivedSessions permanently removes every archived session.
// Returns how many were deleted.
func (a *App) EmptyArchivedSessions() (int, error) {
	ids := make([]string, 0)
	for _, s := range a.ListArchivedSessions() {
		ids = append(ids, s.ID)
	}
	if len(ids) == 0 {
		return 0, nil
	}
	for _, id := range ids {
		a.removeSessionMeta(id)
	}
	if a.running() {
		a.emit("sessions:changed")
		a.emit("sessions:archived-changed")
	}
	return len(ids), nil
}

func (a *App) sessionDTOFromID(id string) SessionDTO {
	if a.pty != nil {
		if s, ok := a.pty.Get(id); ok {
			return a.sessionDTO(s)
		}
	}
	if meta, ok := a.sessionMeta(id); ok {
		return a.metaDTO(meta)
	}
	return SessionDTO{ID: id}
}

// ForkSession opens a sibling agent session on a copy of this conversation.
func (a *App) ForkSession(sessionID string) (SessionDTO, error) {
	return a.ForkSessionFrom(sessionID, "")
}

// DeliverHandoff builds a conversation brief, stores it for the target, and prompts the target to read_handoff.
func (a *App) DeliverHandoff(sourceID, targetID string) (string, error) {
	sourceID = strings.TrimSpace(sourceID)
	targetID = strings.TrimSpace(targetID)
	if sourceID == "" || targetID == "" {
		return "", fmt.Errorf("need a source and target session")
	}
	if sourceID == targetID {
		return "", fmt.Errorf("pick a different session for the hand-off")
	}
	src, ok := a.sessionMeta(sourceID)
	if !ok || src.Archived {
		return "", fmt.Errorf("source session not found")
	}
	tgt, ok := a.sessionMeta(targetID)
	if !ok || tgt.Archived {
		return "", fmt.Errorf("target session not found")
	}
	if _, seat, onTeam := a.orchestratorSeat(targetID); onTeam && seat.State == "dismissed" {
		return "", fmt.Errorf("that team member has already been released")
	}
	if a.owners().Locked(targetID) || a.owners().IsBotSession(targetID) {
		return "", fmt.Errorf("that session is managed and cannot receive a hand-off")
	}
	if a.handoffs == nil {
		return "", fmt.Errorf("hand-offs are not ready")
	}
	// The receiver may be told where to read what was left out for length.
	canReadTool := a.hasControlTools(sessionAdapterID(tgt.AdapterID, tgt.AgentCLI))
	brief := a.briefFor(sourceID, sessionhandoff.Options{
		CanLookUp: canReadTool,
	})
	if strings.TrimSpace(brief) == "" {
		return "", fmt.Errorf("nothing to hand off yet. Chat a bit first.")
	}
	hid, err := a.handoffs.Create(targetID, brief)
	if err != nil {
		return "", err
	}
	existing := len(a.conversationItems(tgt)) > 0
	instructions := sessionhandoff.PromptNew
	if existing {
		instructions = sessionhandoff.PromptExisting
	}
	prompt := sessionhandoff.ReadFilePrompt(a.handoffs.Path(targetID, hid), instructions)
	if canReadTool {
		prompt = sessionhandoff.ReadToolPrompt(hid, instructions)
	}
	go func(sid, p string) {
		_ = a.submitPromptWhenUp(sid, p)
	}(targetID, prompt)
	return hid, nil
}

// HandoffToNewSession creates a fresh agent session and delivers the hand-off into it.
func (a *App) HandoffToNewSession(sourceID string) (SessionDTO, error) {
	return a.HandoffToNewSessionWithAdapter(sourceID, "")
}

// HandoffToNewSessionWithAdapter creates a fresh agent session using the
// requested adapter (falling back to the source's adapter) and delivers the
// conversation hand-off into it.
func (a *App) HandoffToNewSessionWithAdapter(sourceID, targetAdapterID string) (SessionDTO, error) {
	sourceID = strings.TrimSpace(sourceID)
	targetAdapterID = strings.TrimSpace(targetAdapterID)
	meta, ok := a.sessionMeta(sourceID)
	if !ok || meta.Archived {
		return SessionDTO{}, fmt.Errorf("session not found")
	}
	brief := a.ConversationBrief(sourceID)
	if strings.TrimSpace(brief) == "" {
		return SessionDTO{}, fmt.Errorf("nothing to hand off yet. Chat a bit first.")
	}
	adapter := targetAdapterID
	if adapter == "" {
		adapter = meta.AdapterID
	}
	if adapter == "" {
		adapter = meta.AgentCLI
	}
	if adapter == "" {
		adapter = a.defaultAdapterID()
	}
	view := sessionlaunch.NormalizeView(meta.View)
	if targetAdapterID != "" {
		if _, supportsChat := a.chatProvider(adapter); supportsChat {
			view = sessionlaunch.ViewChat
		} else {
			view = sessionlaunch.ViewCLI
		}
	}
	name := strings.TrimSpace(meta.Name)
	if name == "" {
		name = "Session"
	}
	name = name + " hand-off"
	extraArgs := meta.ExtraArgs
	if targetAdapterID != "" && targetAdapterID != meta.AdapterID {
		extraArgs = ""
	}
	dto, err := a.createAgentSession(sessionlaunch.Spec{
		ProjectID: meta.ProjectID,
		Name:      name,
		Cwd:       meta.Cwd,
		AdapterID: adapter,
		View:      view,
		ParentID:  "",
		CreatedBy: "",
		ExtraArgs: extraArgs,
	})
	if err != nil {
		return SessionDTO{}, err
	}
	if _, err := a.DeliverHandoff(sourceID, dto.ID); err != nil {
		return dto, err
	}
	return dto, nil
}
