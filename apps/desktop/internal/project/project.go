package project

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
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

// Add tracks a folder. One that is tracked already, by whatever spelling, is
// returned as it is.
func (s *Service) Add(path, name string) (config.ProjectMeta, error) {
	abs, err := filepath.Abs(path)
	if err != nil {
		return config.ProjectMeta{}, err
	}
	for _, p := range s.store.Get().Projects {
		if sameFolder(p.Path, abs) {
			return p, nil
		}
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

// sameFolder sees through links and, on a disk that ignores it, letter case.
func sameFolder(a, b string) bool {
	if filepath.Clean(a) == filepath.Clean(b) {
		return true
	}
	first, err := os.Stat(a)
	if err != nil {
		return false
	}
	second, err := os.Stat(b)
	return err == nil && os.SameFile(first, second)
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

// SaveCustomScript adds a script to the project, or changes the one with its
// id. Two of its own can't share a name.
func (s *Service) SaveCustomScript(id string, script config.CustomScript) error {
	script.Name, script.Command = strings.TrimSpace(script.Name), strings.TrimSpace(script.Command)
	if script.Name == "" || script.Command == "" {
		return errEmptyScript
	}
	return s.editScripts(id, func(scripts []config.CustomScript) ([]config.CustomScript, error) {
		at := -1
		for i, c := range scripts {
			switch {
			case script.ID != "" && c.ID == script.ID:
				at = i
			case c.Name == script.Name:
				return nil, errScriptNameTaken
			}
		}
		if at >= 0 {
			scripts[at] = script
			return scripts, nil
		}
		script.ID = uuid.NewString()
		return append(scripts, script), nil
	})
}

// RemoveCustomScript forgets one of the project's own scripts.
func (s *Service) RemoveCustomScript(id, scriptID string) error {
	return s.editScripts(id, func(scripts []config.CustomScript) ([]config.CustomScript, error) {
		return slices.DeleteFunc(scripts, func(c config.CustomScript) bool { return c.ID == scriptID }), nil
	})
}

func (s *Service) editScripts(id string, edit func([]config.CustomScript) ([]config.CustomScript, error)) error {
	failed := errNoProject
	err := s.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Projects {
			if cfg.Projects[i].ID != id {
				continue
			}
			var next []config.CustomScript
			// Its own copy: readers may still hold the list as it was.
			if next, failed = edit(slices.Clone(cfg.Projects[i].CustomScripts)); failed == nil {
				cfg.Projects[i].CustomScripts = next
			}
			return
		}
	})
	if failed != nil {
		return failed
	}
	return err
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
