package config

import "path/filepath"

// TakeIn adds another config's projects and sessions to cfg, for when the app
// takes over from a host on the same computer. A folder both have is one
// project: cfg's own. It gives the sessions added, as they are in cfg now.
func TakeIn(cfg *AppConfig, from AppConfig) []SessionMeta {
	byPath, has := map[string]string{}, map[string]bool{}
	for _, p := range cfg.Projects {
		byPath[filepath.Clean(p.Path)] = p.ID
		has[p.ID] = true
	}
	// Appended to copies: what others read of the config isn't written over.
	projects := append([]ProjectMeta(nil), cfg.Projects...)
	now := map[string]string{}
	for _, p := range from.Projects {
		at := filepath.Clean(p.Path)
		if id, ok := byPath[at]; ok {
			now[p.ID] = id
			continue
		}
		if has[p.ID] {
			continue
		}
		p.GroupID = ""
		projects = append(projects, p)
		byPath[at], has[p.ID] = p.ID, true
	}
	known := map[string]bool{}
	for _, s := range cfg.Sessions {
		known[s.ID] = true
	}
	sessions := append([]SessionMeta(nil), cfg.Sessions...)
	var added []SessionMeta
	for _, s := range from.Sessions {
		if known[s.ID] {
			continue
		}
		if id, ok := now[s.ProjectID]; ok {
			s.ProjectID = id
		}
		sessions, added = append(sessions, s), append(added, s)
	}
	cfg.Projects, cfg.Sessions = projects, sessions
	return added
}
