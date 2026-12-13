package main

import (
	"fmt"
	"os"
	"strings"
	"time"

	"qterm/internal/config"
	"qterm/internal/project"
	ptymgr "qterm/internal/pty"
	"qterm/internal/sessionlaunch"
)

// RestartSession closes any dead or existing PTY for sessionID and spawns a
// fresh shell PTY under the same sessionID and working directory while keeping
// session metadata and scrollback intact.
func (a *App) RestartSession(sessionID string) error {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return fmt.Errorf("session not found")
	}
	if a == nil || a.pty == nil {
		return fmt.Errorf("no terminal")
	}
	if a.store != nil {
		if err := a.guardUserLifecycle(sessionID); err != nil {
			return err
		}
	}

	meta, hasMeta := a.sessionMeta(sessionID)
	oldSess, hasLive := a.pty.Get(sessionID)
	if !hasMeta && !hasLive {
		return fmt.Errorf("session not found")
	}
	if !hasMeta && oldSess != nil {
		meta = config.SessionMeta{
			ID:        oldSess.ID,
			Name:      oldSess.Name,
			ProjectID: oldSess.ProjectID,
			Cwd:       oldSess.Cwd,
			Pinned:    oldSess.Pinned,
			CreatedAt: oldSess.CreatedAt,
		}
	}

	cwd := strings.TrimSpace(meta.Cwd)
	if cwd == "" && oldSess != nil {
		cwd = strings.TrimSpace(oldSess.Cwd)
	}
	if cwd == "" && meta.ProjectID != "" && meta.ProjectID != project.HomeID && a.projects != nil {
		if p, ok := a.projects.Get(meta.ProjectID); ok {
			cwd = p.Path
		}
	}
	if cwd == "" {
		if home, err := os.UserHomeDir(); err == nil {
			cwd = home
		}
	}

	// Preserve existing scrollback: flush dirty in-memory bytes or load from disk
	// if not currently buffered.
	if a.scrollback != nil {
		if existing, _ := a.scrollback.Snapshot(sessionID); len(existing) == 0 {
			a.scrollback.Load(sessionID)
		}
	}

	// If a PTY is still registered for this sessionID, park its meta as archived
	// while killing it so onPtyExit does not remove session metadata or scrollback.
	parked := false
	if hasLive {
		if hasMeta && !meta.Archived && a.store != nil {
			_ = a.store.Update(func(cfg *config.AppConfig) {
				for i := range cfg.Sessions {
					if cfg.Sessions[i].ID == sessionID {
						cfg.Sessions[i].Archived = true
						parked = true
						return
					}
				}
			})
		}
		_ = a.pty.Kill(sessionID)
		deadline := time.Now().Add(2 * time.Second)
		for time.Now().Before(deadline) {
			cur, ok := a.pty.Get(sessionID)
			if !ok || cur != oldSess {
				break
			}
			time.Sleep(10 * time.Millisecond)
		}
		// Give waitLoop's synchronous onPtyExit callback a brief window to observe
		// the parked Archived flag before we restore it.
		if parked {
			time.Sleep(25 * time.Millisecond)
		}
	}

	created := meta.CreatedAt
	if created.IsZero() {
		created = time.Now()
	}
	sess, err := a.pty.Create(ptymgr.CreateOpts{
		ID:        sessionID,
		Name:      meta.Name,
		ProjectID: meta.ProjectID,
		Cwd:       cwd,
		Pinned:    meta.Pinned,
		CreatedAt: created,
	})
	if err != nil {
		if parked && a.store != nil {
			_ = a.store.Update(func(cfg *config.AppConfig) {
				for i := range cfg.Sessions {
					if cfg.Sessions[i].ID == sessionID {
						cfg.Sessions[i].Archived = meta.Archived
						return
					}
				}
			})
		}
		return err
	}

	if a.store != nil {
		_ = a.store.Update(func(cfg *config.AppConfig) {
			for i := range cfg.Sessions {
				if cfg.Sessions[i].ID == sessionID {
					cfg.Sessions[i].Archived = false
					cfg.Sessions[i].ArchivedAt = time.Time{}
					cfg.Sessions[i].Cwd = sess.Cwd
					return
				}
			}
			restored := meta
			restored.ID = sessionID
			restored.Cwd = sess.Cwd
			restored.Archived = false
			restored.ArchivedAt = time.Time{}
			cfg.Sessions = append(cfg.Sessions, restored)
		})
	}

	if meta.AgentCLI != "" && meta.AgentSessionID != "" {
		a.bindAgentSession(meta.AgentSessionID, sessionID)
		if meta.View != sessionlaunch.ViewChat {
			a.writeResumeCommand(sessionID, meta.AgentCLI, meta.AgentSessionID)
		}
	}

	a.emit("sessions:changed")
	return nil
}
