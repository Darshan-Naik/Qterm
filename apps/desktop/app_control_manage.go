package main

import (
	"fmt"
	"os"
	"slices"
	"strings"

	"github.com/google/uuid"

	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/git"
	"qterm/internal/orchestrators"
	"qterm/internal/project"
)

// Agents managing the app for the user: its projects, its sessions, its
// orchestrators and its settings.

// confirmed has the user agree to something, each time: what can't be taken
// back, and what decides how much an agent may do. The error is for the agent.
func (h *controlHost) confirmed(caller string, ask chat.Approval) error {
	if !h.app.isChatView(caller) {
		return control.Fail("That needs the user's yes, which can only be asked for in the chat view. Ask them to do it in the app.")
	}
	ask.ID = ask.ToolName + ":" + uuid.NewString()[:8]
	resp, err := h.app.askInChat(caller, ask, nil)
	if err != nil || resp.Decision != "allow" {
		return control.Fail("The user said no. Leave it as it is.")
	}
	return nil
}

func (h *controlHost) ownProject(id string) (config.ProjectMeta, error) {
	if id == "" {
		return config.ProjectMeta{}, control.Fail("Need a projectId, from list_projects.")
	}
	if id == project.HomeID {
		return config.ProjectMeta{}, control.Fail("Home is not a project of the user's own, so it stays as it is.")
	}
	p, ok := h.projectMeta(id)
	if !ok {
		return config.ProjectMeta{}, h.knownProject(id)
	}
	return p, nil
}

func (h *controlHost) projectAnswer(id string) map[string]any {
	p, _ := h.projectMeta(id)
	return map[string]any{"ok": true, "projectId": p.ID, "name": p.Name, "path": p.Path, "color": p.Color}
}

func (h *controlHost) AddProject(caller string, args map[string]any) (any, error) {
	path := argString(args, "path")
	if path == "" {
		return nil, control.Fail("Need the folder's path.")
	}
	me, _ := h.app.sessionMeta(caller)
	dir := expandFolder(me.Cwd, path)
	if home, err := os.UserHomeDir(); err == nil && realPath(home) == realPath(dir) {
		return nil, control.Fail("The home folder is in the app already, as Home.")
	}
	// A bot's own folder is cleared and used again: no place for a project.
	if sessionContainsPath(realPath(h.app.store.DataDir()), realPath(dir)) {
		return nil, control.Fail("That is the app's own folder. A project needs a place of the user's.")
	}
	before := h.app.projects.List()
	place, err := h.placeAt(me, path)
	if err != nil {
		return nil, err
	}
	added := !slices.ContainsFunc(before, func(p config.ProjectMeta) bool { return p.ID == place.projectID })
	if name := argString(args, "name"); added && name != "" {
		if err := h.app.RenameProject(place.projectID, name); err != nil {
			return nil, toolErr(err)
		}
	}
	out := h.projectAnswer(place.projectID)
	out["added"] = added
	return out, nil
}

func (h *controlHost) UpdateProject(_ string, args map[string]any) (any, error) {
	p, err := h.ownProject(argString(args, "projectId"))
	if err != nil {
		return nil, err
	}
	name, color := argString(args, "name"), strings.ToLower(argString(args, "color"))
	if name == "" && color == "" {
		return nil, control.Fail("Pass a name or a color.")
	}
	if colors := h.app.ListProjectColors(); color != "" && !slices.Contains(colors, color) {
		return nil, control.Fail("Pick one of: " + strings.Join(colors, ", ") + ".")
	}
	if color != "" {
		if err := h.app.SetProjectColor(p.ID, color); err != nil {
			return nil, toolErr(err)
		}
		h.app.emit("projects:changed")
	}
	if name != "" {
		if err := h.app.RenameProject(p.ID, name); err != nil {
			return nil, toolErr(err)
		}
	}
	return h.projectAnswer(p.ID), nil
}

func (h *controlHost) RemoveProject(caller string, args map[string]any) (any, error) {
	p, err := h.ownProject(argString(args, "projectId"))
	if err != nil {
		return nil, err
	}
	if h.caller(caller).ProjectID == p.ID {
		return nil, control.Fail("You are running in that project. Ask the user to remove it.")
	}
	folders := []string{p.Path}
	for _, wt := range git.ListWorktrees(p.Path) {
		if wt.Path != "" {
			folders = append(folders, wt.Path)
		}
	}
	if msg := h.app.unsavedInTheWay(folders...); msg != "" {
		return nil, control.Fail(msg)
	}
	count := 0
	for _, s := range h.app.store.Get().Sessions {
		if s.ProjectID == p.ID && runsAgent(s) {
			count++
		}
	}
	goes := fmt.Sprintf("%d sessions go", count)
	if count == 1 {
		goes = "1 session goes"
	}
	if err := h.confirmed(caller, chat.Approval{
		ToolName: "remove_project", Title: "Remove project “" + p.Name + "”",
		Reason: goes + " with it. Files stay on disk.",
	}); err != nil {
		return nil, err
	}
	if err := h.app.RemoveProject(p.ID); err != nil {
		return nil, toolErr(err)
	}
	return map[string]any{"ok": true, "removed": p.Name}, nil
}

func (h *controlHost) ArchiveSession(caller string, args map[string]any) (any, error) {
	id := argString(args, "sessionId")
	if err := h.needSession(id); err != nil {
		return nil, err
	}
	if id == caller {
		return nil, control.Fail("You cannot archive yourself. Just finish your turn.")
	}
	meta, _ := h.app.sessionMeta(id)
	if keeper, kept := h.app.owners().Keeper(id); kept {
		return nil, control.Fail(fmt.Sprintf("%q is managed by %s. Ask it instead.", meta.Name, keeper.Name))
	}
	switch c := h.caller(id); {
	case meta.Archived:
		return nil, control.Fail(fmt.Sprintf("%q is archived already.", meta.Name))
	case c.OnOrchestrator():
		return nil, control.Fail("It is on a team. Use manage_orchestrator.")
	case c.Role == control.RoleBot:
		return nil, control.Fail(fmt.Sprintf("%q is a bot, and is not archived.", meta.Name))
	}
	h.stopOwnTask(caller, id)
	if err := h.app.ArchiveSession(id); err != nil {
		return nil, toolErr(err)
	}
	return map[string]any{"ok": true, "sessionId": id, "archived": meta.Name}, nil
}

func (h *controlHost) PinSession(caller string, args map[string]any) (any, error) {
	id := argString(args, "sessionId")
	if id == "" {
		id = caller
	}
	if err := h.needSession(id); err != nil {
		return nil, err
	}
	if h.caller(id).Role == control.RoleBot {
		return nil, control.Fail("A bot has a place of its own, and is not pinned.")
	}
	if keeper, kept := h.app.owners().Keeper(id); kept {
		meta, _ := h.app.sessionMeta(id)
		return nil, control.Fail(fmt.Sprintf("%q is managed by %s, and is not pinned.", meta.Name, keeper.Name))
	}
	pinned := argBool(args, "pinned", true)
	if !h.app.SetSessionPinned(id, pinned) {
		return nil, control.Fail("That session is not open, so it can't be pinned.")
	}
	return map[string]any{"ok": true, "sessionId": id, "pinned": pinned}, nil
}

func (h *controlHost) ManageOrchestrator(caller string, args map[string]any) (any, error) {
	id, action := argString(args, "orchestratorId"), argString(args, "action")
	o, ok := h.app.orchestratorMeta(id)
	if !ok {
		return nil, control.Fail(fmt.Sprintf("No orchestrator %q. Use list_orchestrators.", id))
	}
	if keeper, kept := h.app.owners().KeeperOfTeam(id); kept && keeper.SessionID != caller {
		return nil, control.Fail(fmt.Sprintf("%q is managed by %s. Ask it instead.", o.Title, keeper.Name))
	}
	var err error
	switch action {
	case "pause":
		if o.Status != orchestrators.StatusActive && o.Status != orchestrators.StatusAwaitingApproval {
			return nil, control.Fail(fmt.Sprintf("%q is not running.", o.Title))
		}
		err = h.app.pauseOrchestrator(id)
	case "resume":
		if o.Status != orchestrators.StatusPaused {
			return nil, control.Fail(fmt.Sprintf("%q is not paused.", o.Title))
		}
		err = h.app.resumeOrchestrator(id)
	case "cancel":
		if orchestratorEnded(o.Status) {
			return nil, control.Fail(fmt.Sprintf("%q has already ended.", o.Title))
		}
		err = h.app.cancelOrchestrator(id, "Cancelled by an agent.")
	case "archive", "restore":
		err = h.app.setOrchestratorArchived(id, action == "archive", "Archived by an agent.")
	default:
		return nil, control.Fail(fmt.Sprintf(`"action" has to be one of: %s.`, strings.Trim(fmt.Sprint(control.OrchestratorActions), "[]")))
	}
	if err != nil {
		return nil, toolErr(err)
	}
	now, _ := h.app.orchestratorMeta(id)
	return map[string]any{"ok": true, "orchestratorId": id, "title": now.Title, "status": now.Status, "archived": now.ArchivedAt > 0}, nil
}

func (h *controlHost) ReadSettings(string, map[string]any) (any, error) {
	settings := h.app.agentSettings()
	out := make([]map[string]any, 0, len(settings))
	for _, s := range settings {
		out = append(out, s.View())
	}
	return out, nil
}

func (h *controlHost) UpdateSettings(caller string, args map[string]any) (any, error) {
	wanted, _ := args["changes"].(map[string]any)
	changes, err := control.PlanChanges(h.app.agentSettings(), wanted)
	if err != nil {
		return nil, err
	}
	if asked := control.Asked(changes); len(asked) > 0 {
		ask := chat.Approval{ToolName: "update_settings", Title: "Change a setting"}
		if len(asked) > 1 {
			ask.Title = fmt.Sprintf("Change %d settings", len(asked))
		}
		for _, c := range asked {
			ask.Changes = append(ask.Changes, chat.ApprovalChange{
				Name: c.Setting.Name, From: c.Setting.InWords(c.From), To: c.Setting.InWords(c.To),
				Text: c.Setting.Kind == control.SettingText,
			})
		}
		if err := h.confirmed(caller, ask); err != nil {
			return nil, err
		}
	}
	changed := map[string]any{}
	defer h.app.emit(settingsChangedEvent)
	for _, c := range changes {
		if err := c.Setting.Write(c.To); err != nil {
			return nil, control.Fail(fmt.Sprintf("%s could not be changed. %s", c.Setting.Name, err.Error()))
		}
		changed[c.Setting.Key] = c.To
	}
	return map[string]any{"ok": true, "changed": changed}, nil
}
