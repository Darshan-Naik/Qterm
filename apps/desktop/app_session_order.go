package main

import (
	"fmt"
	"strings"

	"qterm/internal/config"
)

// ReorderSessions saves the user's order for a project's sessions: ids in
// the order the sidebar should list them. Sessions of other projects in the
// list are ignored; ones left out keep their place after these.
func (a *App) ReorderSessions(projectID string, ids []string) error {
	if a.store == nil {
		return fmt.Errorf("sessions are not ready")
	}
	place := make(map[string]int, len(ids))
	for _, id := range ids {
		id = strings.TrimSpace(id)
		if id != "" {
			if _, dup := place[id]; !dup {
				place[id] = len(place) + 1
			}
		}
	}
	if len(place) == 0 {
		return nil
	}
	err := a.store.Update(func(cfg *config.AppConfig) {
		next := len(place)
		for i := range cfg.Sessions {
			s := &cfg.Sessions[i]
			if s.ProjectID != projectID {
				continue
			}
			if n, ok := place[s.ID]; ok {
				s.SortOrder = n
			} else if s.SortOrder != 0 {
				next++
				s.SortOrder = next
			}
		}
	})
	if err == nil {
		a.emit("sessions:changed")
	}
	return err
}
