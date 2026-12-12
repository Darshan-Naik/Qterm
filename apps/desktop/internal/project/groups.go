package project

import (
	"strings"
	"time"

	"github.com/google/uuid"
	"qterm/internal/config"
)

// ListGroups returns project groups in persisted order.
func (s *Service) ListGroups() []config.ProjectGroup {
	groups := s.store.Get().Groups
	if groups == nil {
		return []config.ProjectGroup{}
	}
	out := make([]config.ProjectGroup, len(groups))
	copy(out, groups)
	return out
}

// ActiveGroupID returns the last focused group, if any.
func (s *Service) ActiveGroupID() string {
	return s.store.Get().ActiveGroupID
}

// CreateGroup adds a named group.
func (s *Service) CreateGroup(name string) (config.ProjectGroup, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		name = "Group"
	}
	g := config.ProjectGroup{
		ID:        uuid.NewString(),
		Name:      name,
		CreatedAt: time.Now(),
	}
	err := s.store.Update(func(cfg *config.AppConfig) {
		cfg.Groups = append(cfg.Groups, g)
		cfg.ActiveGroupID = g.ID
	})
	return g, err
}

// RenameGroup updates a group's display name.
func (s *Service) RenameGroup(id, name string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil
	}
	return s.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Groups {
			if cfg.Groups[i].ID == id {
				cfg.Groups[i].Name = name
				break
			}
		}
	})
}

// RemoveGroup deletes an empty group. Groups that still hold projects are refused.
func (s *Service) RemoveGroup(id string) error {
	cfg := s.store.Get()
	for _, p := range cfg.Projects {
		if p.GroupID == id {
			return errGroupNotEmpty
		}
	}
	return s.store.Update(func(c *config.AppConfig) {
		next := make([]config.ProjectGroup, 0, len(c.Groups))
		for _, g := range c.Groups {
			if g.ID != id {
				next = append(next, g)
			}
		}
		c.Groups = next
		if c.ActiveGroupID == id {
			c.ActiveGroupID = ""
			if len(next) > 0 {
				c.ActiveGroupID = next[0].ID
			}
		}
	})
}

// ReorderGroups persists a new group order.
func (s *Service) ReorderGroups(orderedIDs []string) error {
	return s.store.Update(func(cfg *config.AppConfig) {
		byID := map[string]config.ProjectGroup{}
		for _, g := range cfg.Groups {
			byID[g.ID] = g
		}
		seen := map[string]struct{}{}
		next := make([]config.ProjectGroup, 0, len(cfg.Groups))
		for _, id := range orderedIDs {
			if g, ok := byID[id]; ok {
				next = append(next, g)
				seen[id] = struct{}{}
			}
		}
		for _, g := range cfg.Groups {
			if _, ok := seen[g.ID]; !ok {
				next = append(next, g)
			}
		}
		cfg.Groups = next
	})
}

// SetActiveGroup remembers the focused group (empty clears).
func (s *Service) SetActiveGroup(id string) error {
	return s.store.Update(func(cfg *config.AppConfig) {
		if id != "" {
			found := false
			for _, g := range cfg.Groups {
				if g.ID == id {
					found = true
					break
				}
			}
			if !found {
				return
			}
		}
		cfg.ActiveGroupID = id
	})
}

// MoveProjectToGroup assigns a project to a group, or clears membership when groupID is empty.
func (s *Service) MoveProjectToGroup(projectID, groupID string) error {
	return s.store.Update(func(cfg *config.AppConfig) {
		if groupID != "" {
			found := false
			for _, g := range cfg.Groups {
				if g.ID == groupID {
					found = true
					break
				}
			}
			if !found {
				return
			}
		}
		for i := range cfg.Projects {
			if cfg.Projects[i].ID == projectID {
				cfg.Projects[i].GroupID = groupID
				break
			}
		}
	})
}

// SetProjectColor updates the rail accent for a project.
func (s *Service) SetProjectColor(id, color string) error {
	color = strings.TrimSpace(color)
	if !validColor(color) {
		return errInvalidColor
	}
	return s.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Projects {
			if cfg.Projects[i].ID == id {
				cfg.Projects[i].Color = color
				break
			}
		}
	})
}

// ListColors returns the fixed swatch palette.
func (s *Service) ListColors() []string {
	out := make([]string, len(ProjectColors))
	copy(out, ProjectColors)
	return out
}
