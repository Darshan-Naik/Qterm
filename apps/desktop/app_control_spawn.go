package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/delegation"
	"qterm/internal/project"
	"qterm/internal/sessionlaunch"
)

// spawn_session: an agent starting another session, anywhere: in a project, or
// in any folder on disk.

// first prompt is typed anyway.

// spawnPlace is where a new session goes.
type spawnPlace struct {
	projectID string
	cwd       string
}

func (h *controlHost) SpawnSession(callerSessionID string, args map[string]any) (control.SessionView, error) {
	callerMeta, _ := h.app.sessionMeta(callerSessionID)
	place, err := h.spawnPlace(callerMeta, args)
	if err != nil {
		return control.SessionView{}, err
	}
	adapterID, err := h.spawnAdapterID(argString(args, "adapterId"), callerMeta)
	if err != nil {
		return control.SessionView{}, err
	}
	view := argString(args, "view")
	if view == "" {
		view = h.app.defaultSessionView()
		// Someone working in chat gets a chat: a terminal would be the odd one
		// out.
		if _, chats := h.app.chatProvider(adapterID); chats && sessionlaunch.NormalizeView(callerMeta.View) == sessionlaunch.ViewChat {
			view = sessionlaunch.ViewChat
		}
	}
	if err := h.refuseIfCrowded(place.projectID); err != nil {
		return control.SessionView{}, err
	}

	caller := h.caller(callerSessionID)
	spec := sessionlaunch.Spec{
		ProjectID: place.projectID,
		Name:      argString(args, "name"),
		NameFixed: argString(args, "name") != "", // what the user was told to look for
		Cwd:       place.cwd,
		AdapterID: adapterID,
		View:      sessionlaunch.NormalizeView(view),
		CreatedBy: createdByAgent,
		ExtraArgs: argString(args, "extraArgs"),
	}
	if spec.ExtraArgs != "" && spec.View == sessionlaunch.ViewChat {
		return control.SessionView{}, control.Fail(`A session in the chat view takes no flags. Leave out extraArgs, or pass view "cli".`)
	}
	// The user's from the start; a bot that wants it to itself uses
	// bot_start_session.
	if caller.Role == control.RoleBot {
		spec.BotRun = &config.BotRun{BotID: caller.BotID}
	}
	if isSubSession(caller, args, place.projectID) {
		spec.ParentID = callerSessionID
	}
	dto, err := h.app.createAgentSession(spec)
	if err != nil {
		return control.SessionView{}, err
	}
	// A bot follows what it starts, so it hears when the session finishes a turn.
	if caller.Role == control.RoleBot {
		_ = h.app.AddBotFollowedSession(caller.BotID, dto.ID)
	}
	if prompt := argString(args, "prompt"); prompt != "" {
		go func() { _ = h.app.submitPromptWhenUp(dto.ID, prompt) }()
	}
	return h.viewOf(dto), nil
}

// isSubSession decides whether a new session is the caller's helper, nested
// under it and closed with it, or one of its own that outlives it. Left unsaid,
// only at home: work handed to another project usually isn't part of the
// caller's job. Never one a bot starts, which is the user's.
func isSubSession(caller control.Caller, args map[string]any, projectID string) bool {
	if caller.Role == control.RoleBot {
		return false
	}
	if sub, ok := args["subSession"].(bool); ok {
		return sub
	}
	return normProjectID(projectID) == caller.ProjectID
}

// agentSessionsIn counts live sessions agents started in a project, whichever
// of its worktrees they run in. A delegated task that is over is only kept to be
// read.
func agentSessionsIn(cfg config.AppConfig, projectID string) int {
	n := 0
	for _, s := range cfg.Sessions {
		over := s.Delegated != nil && s.Delegated.Status != delegation.Working
		if !over && !s.Archived && s.CreatedBy == createdByAgent && runsAgent(s) && normProjectID(s.ProjectID) == normProjectID(projectID) {
			n++
		}
	}
	return n
}

func (h *controlHost) spawnPlace(caller config.SessionMeta, args map[string]any) (spawnPlace, error) {
	projectID, path, cwd := argString(args, "projectId"), argString(args, "path"), argString(args, "cwd")
	if path != "" {
		if projectID != "" {
			return spawnPlace{}, control.Fail("Pass projectId or path, not both.")
		}
		return h.placeAt(caller, path)
	}
	if projectID == "" {
		if cwd == "" {
			cwd = caller.Cwd
		}
		projectID = caller.ProjectID
	} else if projectID != project.HomeID {
		if _, ok := h.app.projects.Get(projectID); !ok {
			return spawnPlace{}, control.Fail(fmt.Sprintf("No project %q. Use list_projects to see what there is.", projectID))
		}
	}
	if cwd != "" {
		cwd = expandFolder(caller.Cwd, cwd)
		if !isDir(cwd) {
			return spawnPlace{}, control.Fail(fmt.Sprintf("No folder at %q.", cwd))
		}
	}
	return spawnPlace{projectID: normProjectID(projectID), cwd: cwd}, nil
}

// placeAt is a folder named by path: the project already open there, the
// project it is a worktree of, or the folder opened as a new project, as if the
// user had added it but without taking them there.
func (h *controlHost) placeAt(caller config.SessionMeta, path string) (spawnPlace, error) {
	dir := expandFolder(caller.Cwd, path)
	if !isDir(dir) {
		return spawnPlace{}, control.Fail(fmt.Sprintf("No folder at %q.", dir))
	}
	for _, p := range h.app.projects.List() {
		if p.Path != "" && filepath.Clean(p.Path) == dir {
			return spawnPlace{projectID: p.ID, cwd: dir}, nil
		}
	}
	if p, ok := h.app.projectOfWorktree(dir); ok {
		return spawnPlace{projectID: p.ID, cwd: dir}, nil
	}
	added, err := h.app.projects.Add(dir, "")
	if err != nil {
		return spawnPlace{}, control.Fail("That folder could not be opened. " + err.Error())
	}
	h.app.emit("projects:added", added)
	return spawnPlace{projectID: added.ID, cwd: dir}, nil
}

// expandFolder makes a path an agent gave absolute: ~ is home, and a relative
// one is from where it runs.
func expandFolder(from, path string) string {
	if path == "~" || strings.HasPrefix(path, "~/") {
		if home, err := os.UserHomeDir(); err == nil {
			path = home + path[1:]
		}
	}
	if !filepath.IsAbs(path) {
		path = filepath.Join(from, path)
	}
	return filepath.Clean(path)
}
