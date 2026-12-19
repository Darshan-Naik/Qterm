package project

import (
	"path/filepath"
	"time"

	"github.com/google/uuid"
	"qterm/internal/config"
)

const (
	HomeID = "home"
)

type Service struct {
	store *config.Store
}

func NewService(store *config.Store) *Service {
	return &Service{store: store}
}

func (s *Service) List() []config.ProjectMeta {
	return s.store.Get().Projects
}

func (s *Service) Add(path, name string) (config.ProjectMeta, error) {
	abs, err := filepath.Abs(path)
	if err != nil {
		return config.ProjectMeta{}, err
	}
	if name == "" {
		name = filepath.Base(abs)
	}
	color := nextColor(len(s.store.Get().Projects))
	p := config.ProjectMeta{
		ID:      uuid.NewString(),
		Name:    name,
		Path:    abs,
		Color:   color,
		AddedAt: time.Now(),
	}
	err = s.store.Update(func(cfg *config.AppConfig) {
		cfg.Projects = append(cfg.Projects, p)
	})
	return p, err
}

func (s *Service) Remove(id string) error {
	return s.store.Update(func(cfg *config.AppConfig) {
		next := make([]config.ProjectMeta, 0, len(cfg.Projects))
		for _, p := range cfg.Projects {
			if p.ID != id {
				next = append(next, p)
			}
		}
		cfg.Projects = next
		delete(cfg.Layouts, id)
		sessions := make([]config.SessionMeta, 0)
		for _, sess := range cfg.Sessions {
			if sess.ProjectID != id {
				sessions = append(sessions, sess)
			}
		}
		cfg.Sessions = sessions
	})
}

func (s *Service) Rename(id, name string) error {
	return s.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Projects {
			if cfg.Projects[i].ID == id {
				cfg.Projects[i].Name = name
				break
			}
		}
	})
}

type WorktreePrefs struct {
	Setup   string `json:"worktreeSetup"`
	Cleanup string `json:"worktreeCleanup"`
	Shared  string `json:"worktreeShared"`
}

func (s *Service) UpdateWorktreePrefs(id string, prefs WorktreePrefs) error {
	return s.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Projects {
			if cfg.Projects[i].ID == id {
				cfg.Projects[i].WorktreeSetup = prefs.Setup
				cfg.Projects[i].WorktreeCleanup = prefs.Cleanup
				cfg.Projects[i].WorktreeShared = prefs.Shared
				break
			}
		}
	})
}

// SetPackageManager stores the project's package-manager override; empty
// clears it.
func (s *Service) SetPackageManager(id, pm string) error {
	return s.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Projects {
			if cfg.Projects[i].ID == id {
				cfg.Projects[i].PackageManager = pm
				break
			}
		}
	})
}

func (s *Service) Get(id string) (config.ProjectMeta, bool) {
	for _, p := range s.store.Get().Projects {
		if p.ID == id {
			return p, true
		}
	}
	return config.ProjectMeta{}, false
}

// Reorder puts projects in the given order. Unknown ids are skipped and
// projects missing from the list keep their relative order at the end.
func (s *Service) Reorder(orderedIDs []string) error {
	return s.store.Update(func(cfg *config.AppConfig) {
		byID := make(map[string]config.ProjectMeta, len(cfg.Projects))
		for _, p := range cfg.Projects {
			byID[p.ID] = p
		}
		seen := make(map[string]struct{}, len(orderedIDs))
		next := make([]config.ProjectMeta, 0, len(cfg.Projects))
		for _, id := range orderedIDs {
			if _, dup := seen[id]; dup {
				continue
			}
			if p, ok := byID[id]; ok {
				next = append(next, p)
				seen[id] = struct{}{}
			}
		}
		for _, p := range cfg.Projects {
			if _, ok := seen[p.ID]; !ok {
				next = append(next, p)
			}
		}
		cfg.Projects = next
	})
}
