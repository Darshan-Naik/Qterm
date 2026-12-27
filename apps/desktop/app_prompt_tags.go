package main

import (
	"cmp"
	"path/filepath"
	"slices"

	"qterm/internal/chat"
	"qterm/internal/config"
)

// PromptTags is what "@" in a prompt box can name besides files: sessions,
// projects, and the agents work can be given to. Asked of the app rather than
// read from a window's store, as not every window with a prompt box has one.
type PromptTags struct {
	Sessions []PromptTagSession `json:"sessions"` // last active first
	Projects []PromptTagProject `json:"projects"`
	Agents   []PromptTagAgent   `json:"agents"`
}

type PromptTagSession struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	ProjectID string `json:"projectId"`
	// Where is its project's name, and its worktree's when it has one.
	Where string `json:"where"`
	Color string `json:"color,omitempty"`
}

type PromptTagProject struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Path  string `json:"path"`
	Color string `json:"color,omitempty"`
}

type PromptTagAgent struct {
	AdapterID string           `json:"adapterId"`
	Name      string           `json:"name"`
	Models    []chat.ModelInfo `json:"models"`
}

func (a *App) PromptTags() PromptTags {
	cfg := a.store.Get()
	out := PromptTags{Sessions: []PromptTagSession{}, Projects: []PromptTagProject{}, Agents: []PromptTagAgent{}}
	byID := make(map[string]config.ProjectMeta, len(cfg.Projects))
	for _, p := range cfg.Projects {
		byID[p.ID] = p
		out.Projects = append(out.Projects, PromptTagProject{ID: p.ID, Name: p.Name, Path: p.Path, Color: p.Color})
	}
	for _, s := range taggableSessions(cfg.Sessions) {
		where := cmp.Or(byID[s.ProjectID].Name, "Home")
		if root := a.sessionWorktree(s.ProjectID, s.Cwd); root != "" {
			where += " · " + filepath.Base(root)
		}
		out.Sessions = append(out.Sessions, PromptTagSession{
			ID: s.ID, Name: s.Name, ProjectID: s.ProjectID, Where: where, Color: byID[s.ProjectID].Color,
		})
	}
	// Those with a chat view, which is where work given to them is done.
	for _, p := range a.buildChatModelsSnap("", "", nil).Providers {
		out.Agents = append(out.Agents, PromptTagAgent{AdapterID: p.AdapterID, Name: p.Name, Models: p.Models})
	}
	return out
}

// taggableSessions are the live ones an agent runs in, last active first.
// What an extension runs out of sight isn't the user's to name.
func taggableSessions(all []config.SessionMeta) []config.SessionMeta {
	out := make([]config.SessionMeta, 0, len(all))
	for _, s := range all {
		if runsAgent(s) && !s.Archived && !s.Background {
			out = append(out, s)
		}
	}
	at := func(s config.SessionMeta) int64 { return max(s.LastActiveAt, s.CreatedAt.UnixMilli()) }
	slices.SortStableFunc(out, func(x, y config.SessionMeta) int { return cmp.Compare(at(y), at(x)) })
	return out
}
