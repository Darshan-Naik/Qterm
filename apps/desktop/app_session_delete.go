package main

import (
	"fmt"
	"slices"
	"strings"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/config"
	"qterm/internal/managed"
)

// historyRecheckDelay is how long after a delete the agent's records are
// looked at again: an agent on its way out can still write its transcript
// back after it was stopped.
const historyRecheckDelay = 4 * time.Second

// agentRecord is one conversation the agent keeps for a session.
type agentRecord struct {
	cli string
	cwd string
	id  string
}

// sessionRecords is every record a session's conversation is in: its own,
// the ones it moved off on a rewind, and what it held with earlier agents.
func sessionRecords(meta config.SessionMeta) []agentRecord {
	var out []agentRecord
	seen := map[string]bool{}
	add := func(cli, cwd, id string) {
		id = strings.TrimSpace(id)
		if cli == "" || id == "" || seen[id] {
			return
		}
		seen[id] = true
		out = append(out, agentRecord{cli: cli, cwd: cwd, id: id})
	}
	cli := meta.AgentCLI
	if cli == "" {
		cli = meta.AdapterID
	}
	add(cli, meta.Cwd, meta.AgentSessionID)
	for _, id := range meta.RewoundFrom {
		add(cli, meta.Cwd, id)
	}
	for _, part := range meta.EarlierConversations {
		add(part.AdapterID, part.Cwd, part.ResumeID)
	}
	return out
}

// unsharedRecords drops the records a session that stays still shows: a fork
// shares what its original held with earlier agents.
func unsharedRecords(records []agentRecord, left []config.SessionMeta) []agentRecord {
	shown := map[string]bool{}
	for _, meta := range left {
		for _, rec := range sessionRecords(meta) {
			shown[rec.id] = true
		}
	}
	return slices.DeleteFunc(records, func(r agentRecord) bool { return shown[r.id] })
}

// sessionDeleteSet is what deleting these sessions removes: each one, and a
// live session's sub-sessions with it. Sessions an orchestrator or bot still runs are
// never in it; a root that is one is refused.
func (a *App) sessionDeleteSet(ids []string) ([]config.SessionMeta, error) {
	cfg := a.store.Get()
	st := a.harnessState()
	locked := func(id string) bool {
		return managed.IsManaged(st, id) || managed.IsBotSession(st, id)
	}
	byID := make(map[string]config.SessionMeta, len(cfg.Sessions))
	children := map[string][]string{}
	for _, s := range cfg.Sessions {
		byID[s.ID] = s
		if s.ParentSessionID != "" && s.ParentSessionID != s.ID {
			children[s.ParentSessionID] = append(children[s.ParentSessionID], s.ID)
		}
	}
	out := make([]config.SessionMeta, 0, len(ids))
	taken := map[string]bool{}
	var collect func(id string)
	collect = func(id string) {
		meta, ok := byID[id]
		if !ok || taken[id] || meta.Archived || locked(id) {
			return
		}
		taken[id] = true
		out = append(out, meta)
		for _, child := range children[id] {
			collect(child)
		}
	}
	for _, raw := range ids {
		id := strings.TrimSpace(raw)
		meta, ok := byID[id]
		if !ok {
			continue
		}
		if locked(id) {
			return nil, fmt.Errorf("%s", managed.Refusal)
		}
		if meta.Archived {
			if !taken[id] {
				taken[id] = true
				out = append(out, meta)
			}
			continue
		}
		collect(id)
	}
	return out, nil
}

// DeleteSessionsWithHistory deletes sessions from the app and then the
// agent's own record of each, so they can't be found or resumed from the
// agent's side either. A live session takes its sub-sessions with it.
// Refuses a session a team or bot still runs. Returns the ids removed.
func (a *App) DeleteSessionsWithHistory(ids []string) ([]string, error) {
	if a.store == nil {
		return nil, fmt.Errorf("sessions are not ready")
	}
	doomed, err := a.sessionDeleteSet(ids)
	if err != nil {
		return nil, err
	}
	removed := make([]string, 0, len(doomed))
	records := make([]agentRecord, 0, len(doomed))
	archived := false
	for _, meta := range doomed {
		records = append(records, sessionRecords(meta)...)
		a.taskClosed(meta.ID)
		// Meta first, so the pty's exit doesn't race it.
		a.removeSessionMeta(meta.ID)
		if meta.Archived {
			archived = true
		} else {
			a.stopSession(meta.ID)
		}
		removed = append(removed, meta.ID)
	}
	if len(removed) > 0 {
		a.emit("sessions:changed")
		if archived {
			a.emit("sessions:archived-changed")
		}
	}
	records = unsharedRecords(records, a.store.Get().Sessions)
	// After the sessions are gone, so their agents are stopped and can't
	// write the record back.
	deleteAgentRecords(records)
	if len(records) > 0 {
		go func() {
			time.Sleep(historyRecheckDelay)
			var again []agentRecord
			for _, r := range records {
				if agentcli.TranscriptPath(r.cli, r.cwd, r.id) != "" {
					again = append(again, r)
				}
			}
			deleteAgentRecords(again)
		}()
	}
	return removed, nil
}

// DeleteSessionWithHistory is DeleteSessionsWithHistory for one session.
func (a *App) DeleteSessionWithHistory(id string) ([]string, error) {
	return a.DeleteSessionsWithHistory([]string{id})
}

func deleteAgentRecords(records []agentRecord) {
	for _, r := range records {
		// Best effort: the app's session is already gone.
		_, _ = agentcli.DeleteHistory(r.cli, r.id)
	}
}
