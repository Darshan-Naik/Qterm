package main

import (
	"fmt"
	"os"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"qterm/internal/appext"
	"qterm/internal/bots"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/project"
	"qterm/internal/sessionlaunch"
	"qterm/internal/teams"
)

const (
	maxPastSessions   = 30
	maxProblemFiles   = 10
	maxProblemsPerFile = 50
	maxAppextLogTail  = 40
)

func (h *controlHost) FindPastSessions(caller string, args map[string]any) (any, error) {
	_ = caller
	query := argString(args, "query")
	adapterID := argString(args, "adapterId")
	projectID := h.resolveProjectID(caller, argString(args, "projectId"))

	var cwdFilter string
	if projectID != "" && projectID != project.HomeID {
		if p, ok := h.app.projects.Get(projectID); ok {
			cwdFilter = strings.TrimRight(p.Path, string(os.PathSeparator))
		}
	}

	hist := h.app.ListAgentSessions(query, adapterID)
	liveByResume := map[string]config.SessionMeta{}
	archivedByResume := map[string]config.SessionMeta{}
	if h.app.store != nil {
		cfg := h.app.store.Get()
		for _, s := range cfg.Sessions {
			if s.AgentSessionID == "" {
				continue
			}
			if s.Archived {
				archivedByResume[s.AgentSessionID] = s
			} else {
				liveByResume[s.AgentSessionID] = s
			}
		}
	}

	type row struct {
		ConversationID string `json:"conversationId"`
		ProjectID      string `json:"projectId,omitempty"`
		ProjectName    string `json:"projectName,omitempty"`
		AdapterID      string `json:"adapterId"`
		Summary        string `json:"summary"`
		LastActiveAt   string `json:"lastActiveAt,omitempty"`
		Messages       int    `json:"messages,omitempty"`
		OpenSessionID  string `json:"openSessionId,omitempty"`
		Link           string `json:"link,omitempty"`
		Archived       bool   `json:"archived,omitempty"`
		updated        int64
	}

	seen := map[string]struct{}{}
	out := make([]row, 0, len(hist))
	for _, s := range hist {
		key := s.CLI + ":" + s.ID
		if _, ok := seen[key]; ok {
			continue
		}
		if cwdFilter != "" && s.Cwd != "" {
			sc := strings.TrimRight(s.Cwd, string(os.PathSeparator))
			if sc != cwdFilter && !strings.HasPrefix(sc, cwdFilter+string(os.PathSeparator)) {
				continue
			}
		}
		seen[key] = struct{}{}
		summary := strings.TrimSpace(s.Title)
		if summary == "" {
			summary = strings.TrimSpace(s.Preview)
		}
		if utf8.RuneCountInString(summary) > 160 {
			r := []rune(summary)
			summary = string(r[:160])
		}
		r := row{
			ConversationID: s.ID,
			AdapterID:      s.CLI,
			Summary:        summary,
			updated:        s.UpdatedAt,
		}
		if s.UpdatedAt > 0 {
			r.LastActiveAt = time.UnixMilli(s.UpdatedAt).UTC().Format(time.RFC3339)
		}
		if live, ok := liveByResume[s.ID]; ok {
			r.OpenSessionID = live.ID
			r.ProjectID = live.ProjectID
			r.Link = "qterm://session/" + live.ID
		} else if arch, ok := archivedByResume[s.ID]; ok {
			r.Archived = true
			r.OpenSessionID = arch.ID
			r.ProjectID = arch.ProjectID
			r.Link = "qterm://session/" + arch.ID
		}
		if r.ProjectID == "" && projectID != "" {
			r.ProjectID = projectID
		}
		if r.ProjectID != "" && r.ProjectID != project.HomeID {
			if p, ok := h.app.projects.Get(r.ProjectID); ok {
				r.ProjectName = p.Name
			}
		}
		out = append(out, r)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].updated > out[j].updated })
	if len(out) > maxPastSessions {
		out = out[:maxPastSessions]
	}
	return out, nil
}

func (h *controlHost) ReopenSession(caller string, args map[string]any) (any, error) {
	_ = caller
	conversationID := argString(args, "conversationId")
	if conversationID == "" {
		return nil, control.Fail("Need a conversation id.")
	}
	projectID := h.resolveProjectID(caller, argString(args, "projectId"))
	adapterID := argString(args, "adapterId")
	name := argString(args, "name")

	if h.app.store != nil {
		cfg := h.app.store.Get()
		for _, s := range cfg.Sessions {
			if s.AgentSessionID != conversationID {
				continue
			}
			if s.Archived {
				dto, err := h.app.UnarchiveSession(s.ID)
				if err != nil {
					return nil, control.Fail(err.Error())
				}
				return map[string]any{
					"ok": true, "restoredFromArchive": true,
					"sessionId": dto.ID, "conversationId": conversationID,
					"link": "qterm://session/" + dto.ID,
				}, nil
			}
			return map[string]any{
				"ok": true, "alreadyOpen": true,
				"sessionId": s.ID, "conversationId": conversationID,
				"link": "qterm://session/" + s.ID,
			}, nil
		}
	}

	if adapterID == "" {
		hits := h.app.ListAgentSessions(conversationID, "")
		for _, hit := range hits {
			if hit.ID == conversationID {
				adapterID = hit.CLI
				if projectID == "" && hit.Cwd != "" && h.app.projects != nil {
					for _, p := range h.app.ListProjects() {
						root := strings.TrimRight(p.Path, string(os.PathSeparator))
						if hit.Cwd == root || strings.HasPrefix(hit.Cwd, root+string(os.PathSeparator)) {
							projectID = p.ID
							break
						}
					}
				}
				if name == "" {
					name = hit.Title
				}
				break
			}
		}
	}
	if adapterID == "" {
		return nil, control.Fail("Could not find that conversation.")
	}

	dto, err := h.app.ResumeAgentSession(adapterID, conversationID, projectID)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	if name != "" && name != dto.Name {
		if h.app.RenameSession(dto.ID, name) {
			dto.Name = name
		}
	}
	return map[string]any{
		"ok": true, "sessionId": dto.ID, "conversationId": conversationID,
		"adapterId": adapterID, "link": "qterm://session/" + dto.ID,
	}, nil
}

func (h *controlHost) ReadProblems(caller string, args map[string]any) (any, error) {
	_ = caller
	projectID := h.resolveProjectID(caller, argString(args, "projectId"))
	if projectID == "" || projectID == project.HomeID {
		return nil, control.Fail("Pick a project (not Home) for problems.")
	}
	if h.app.lsp == nil {
		return map[string]any{"files": []any{}}, nil
	}
	var paths []string
	if raw, ok := args["paths"].([]any); ok {
		for _, v := range raw {
			if s, ok := v.(string); ok && strings.TrimSpace(s) != "" {
				paths = append(paths, strings.TrimSpace(s))
			}
		}
	}
	events := h.app.lsp.KnownProblems(projectID, paths)
	files := make([]map[string]any, 0, len(events))
	for _, ev := range events {
		if len(files) >= maxProblemFiles {
			break
		}
		problems := make([]map[string]any, 0)
		errorsN, warningsN := 0, 0
		for _, d := range ev.Diagnostics {
			if len(problems) >= maxProblemsPerFile {
				break
			}
			m, _ := d.(map[string]any)
			if m == nil {
				continue
			}
			sev := severityRank(m["severity"])
			msg, _ := m["message"].(string)
			if strings.TrimSpace(msg) == "" {
				continue
			}
			entry := map[string]any{
				"severity": severityLabel(sev),
				"message":  msg,
			}
			if rng, ok := m["range"].(map[string]any); ok {
				if start, ok := rng["start"].(map[string]any); ok {
					entry["line"] = start["line"]
					entry["character"] = start["character"]
				}
			}
			problems = append(problems, entry)
			if sev <= 1 {
				errorsN++
			} else if sev == 2 {
				warningsN++
			}
		}
		sort.SliceStable(problems, func(i, j int) bool {
			return severityRank(problems[i]["severity"]) < severityRank(problems[j]["severity"])
		})
		path := strings.TrimPrefix(ev.URI, "file://")
		files = append(files, map[string]any{
			"path": path, "errors": errorsN, "warnings": warningsN, "problems": problems,
		})
	}
	return map[string]any{"files": files}, nil
}

func severityRank(v any) int {
	switch t := v.(type) {
	case float64:
		return int(t)
	case int:
		return t
	case string:
		switch strings.ToLower(t) {
		case "error", "1":
			return 1
		case "warning", "2":
			return 2
		case "information", "info", "3":
			return 3
		case "hint", "4":
			return 4
		}
	}
	return 4
}

func severityLabel(sev int) string {
	switch sev {
	case 1:
		return "error"
	case 2:
		return "warning"
	case 3:
		return "info"
	default:
		return "hint"
	}
}

func (h *controlHost) BotDispatch(caller string, args map[string]any) (any, error) {
	botID := h.botIDForCaller(caller)
	if botID == "" {
		return nil, control.Fail("Only a bot session can dispatch jobs.")
	}
	title := argString(args, "title")
	brief := argString(args, "brief")
	if title == "" || brief == "" {
		return nil, control.Fail("Need a title and brief.")
	}
	projectID := h.resolveProjectID(caller, argString(args, "projectId"))
	adapterID := argString(args, "adapterId")
	if adapterID == "" {
		for _, b := range h.app.ListBots() {
			if b.ID == botID {
				adapterID = b.AdapterID
				break
			}
		}
	}
	if adapterID == "" {
		adapterID = h.app.defaultAdapterID()
	}
	sess, err := h.app.createAgentSession(sessionlaunch.Spec{
		ProjectID: projectID,
		Name:      title,
		AdapterID: adapterID,
		View:      sessionlaunch.ViewChat,
		CreatedBy: "bot",
		ParentID:  caller,
	})
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	job, err := h.app.AttachBotJob(botID, title, brief, projectID, sess.ID)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	_ = h.app.AddBotFollowedSession(botID, sess.ID)
	if h.app.follows != nil {
		h.app.follows.Follow(caller, sess.ID)
	}
	_ = h.app.submitPrompt(sess.ID, brief)
	return jobView(job), nil
}

func (h *controlHost) BotTell(caller string, args map[string]any) (any, error) {
	from := h.botIDForCaller(caller)
	if from == "" {
		return nil, control.Fail("Only a bot session can tell other bots.")
	}
	message := argString(args, "message")
	if message == "" {
		return nil, control.Fail("Need a message.")
	}
	var targets []string
	switch v := args["to"].(type) {
	case string:
		if strings.EqualFold(strings.TrimSpace(v), "all") {
			for _, b := range h.app.ListBots() {
				if b.ID != from {
					targets = append(targets, b.ID)
				}
			}
		} else if id := strings.TrimSpace(v); id != "" {
			targets = append(targets, id)
		}
	case []any:
		for _, item := range v {
			if s, ok := item.(string); ok && strings.TrimSpace(s) != "" {
				targets = append(targets, strings.TrimSpace(s))
			}
		}
	}
	if len(targets) == 0 {
		return nil, control.Fail("Need to: bot ids or \"all\".")
	}
	fromName := from
	for _, b := range h.app.ListBots() {
		if b.ID == from {
			fromName = b.Name
			break
		}
	}
	body := fmt.Sprintf("Message from bot %s: %s", fromName, message)
	sent := make([]string, 0, len(targets))
	for _, id := range targets {
		for _, b := range h.app.ListBots() {
			if b.ID != id || b.SessionID == "" {
				continue
			}
			if err := h.app.submitPrompt(b.SessionID, body); err == nil {
				sent = append(sent, id)
			}
		}
	}
	return map[string]any{"ok": true, "sentTo": sent}, nil
}

func (h *controlHost) BotRemember(caller string, args map[string]any) (any, error) {
	botID := argString(args, "botId")
	if botID == "" {
		botID = h.botIDForCaller(caller)
	}
	if botID == "" {
		return nil, control.Fail("Need a bot id (or call from a bot session).")
	}
	note := strings.TrimSpace(argString(args, "note"))
	if note == "" {
		return nil, control.Fail("Need a note.")
	}
	note = strings.ReplaceAll(note, "\n", " ")
	cur, err := h.app.BotMemoryRead(botID)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	cur = strings.TrimRight(cur, "\n")
	next := note
	if cur != "" {
		next = cur + "\n" + note
	}
	res := h.app.BotMemoryWrite(botID, next+"\n")
	if !res.OK {
		return nil, control.Fail(res.Error)
	}
	return map[string]any{"ok": true}, nil
}

func (h *controlHost) BotCancelJob(caller string, args map[string]any) (any, error) {
	jobID := argString(args, "jobId")
	if jobID == "" {
		return nil, control.Fail("Need a job id.")
	}
	botID := h.botIDForCaller(caller)
	owned := false
	for _, j := range h.app.ListBotJobs() {
		if j.ID != jobID {
			continue
		}
		if botID != "" && j.BotID != botID {
			return nil, control.Fail("That job belongs to another bot.")
		}
		owned = true
		break
	}
	if !owned && botID != "" {
		return nil, control.Fail("Job not found.")
	}
	if err := h.app.CancelBotJob(jobID); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "jobId": jobID, "status": bots.JobCancelled}, nil
}

func (h *controlHost) BotUnfollowSession(caller string, args map[string]any) (any, error) {
	botID := argString(args, "botId")
	if botID == "" {
		botID = h.botIDForCaller(caller)
	}
	if botID == "" {
		return nil, control.Fail("Need a bot id (or call from a bot session).")
	}
	sid := argString(args, "sessionId")
	if sid == "" {
		return nil, control.Fail("Need a session id.")
	}
	if err := h.app.RemoveBotFollowedSession(botID, sid); err != nil {
		return nil, control.Fail(err.Error())
	}
	if h.app.follows != nil {
		h.app.follows.Unfollow(caller, sid)
	}
	following := []string{}
	for _, b := range h.app.ListBots() {
		if b.ID == botID {
			following = append(following, b.FollowedSessionIDs...)
			break
		}
	}
	return map[string]any{"ok": true, "following": following}, nil
}

func (h *controlHost) teamForCaller(caller, teamID string) (TeamDTO, error) {
	teamID = strings.TrimSpace(teamID)
	list := h.app.ListTeams()
	if teamID != "" {
		for _, t := range list {
			if t.ID == teamID {
				return t, nil
			}
		}
		return TeamDTO{}, control.Fail("Team not found.")
	}
	for _, t := range list {
		if t.LeadSessionID == caller {
			return t, nil
		}
		for _, m := range t.Members {
			if m.SessionID == caller {
				return t, nil
			}
		}
	}
	return TeamDTO{}, control.Fail("Not on a team (pass teamId).")
}

func (h *controlHost) TeamRoster(caller string, args map[string]any) (any, error) {
	t, err := h.teamForCaller(caller, argString(args, "teamId"))
	if err != nil {
		return nil, err
	}
	return teamDTOView(t, h.SessionStatus), nil
}

func (h *controlHost) TeamMessage(caller string, args map[string]any) (any, error) {
	t, err := h.teamForCaller(caller, argString(args, "teamId"))
	if err != nil {
		return nil, err
	}
	to := argString(args, "to")
	body := argString(args, "body")
	if to == "" || body == "" {
		return nil, control.Fail("Need to and body.")
	}
	kind := argString(args, "kind")
	if kind == "" {
		kind = "note"
	}
	memberOK := false
	for _, m := range t.Members {
		if m.SessionID == to {
			memberOK = true
			break
		}
	}
	if !memberOK {
		return nil, control.Fail("That session is not on this team.")
	}
	prompt := fmt.Sprintf("[%s] %s", kind, body)
	if err := h.app.submitPrompt(to, prompt); err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{"ok": true, "teamId": t.ID, "to": to, "kind": kind}, nil
}

func (h *controlHost) TeamRequestGate(caller string, args map[string]any) (any, error) {
	t, err := h.teamForCaller(caller, argString(args, "teamId"))
	if err != nil {
		return nil, err
	}
	summary := argString(args, "summary")
	if summary == "" {
		return nil, control.Fail("Need a summary.")
	}
	checkpoint := argString(args, "checkpoint")
	gate, err := h.app.RequestTeamGate(t.ID, caller, checkpoint, summary)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{
		"ok": true, "gateId": gate.ID, "teamId": gate.TeamID,
		"checkpoint": gate.Checkpoint, "decision": gate.Decision,
	}, nil
}

func (h *controlHost) TeamFinish(caller string, args map[string]any) (any, error) {
	t, err := h.teamForCaller(caller, argString(args, "teamId"))
	if err != nil {
		return nil, err
	}
	if t.LeadSessionID != caller {
		return nil, control.Fail("Only the lead can finish a team.")
	}
	summary := argString(args, "summary")
	if summary == "" {
		return nil, control.Fail("Need a summary.")
	}
	ok := false
	_ = h.app.store.Update(func(cfg *config.AppConfig) {
		for i := range cfg.Teams {
			if cfg.Teams[i].ID != t.ID {
				continue
			}
			cfg.Teams[i].Status = teams.StatusDone
			cfg.Teams[i].Brief = strings.TrimSpace(cfg.Teams[i].Brief)
			if summary != "" {
				if cfg.Teams[i].Brief != "" {
					cfg.Teams[i].Brief += "\n"
				}
				cfg.Teams[i].Brief += "Finished: " + summary
			}
			ok = true
			return
		}
	})
	if !ok {
		return nil, control.Fail("Team not found.")
	}
	if h.app.app != nil {
		h.app.emit("teams:changed")
	}
	return map[string]any{"ok": true, "teamId": t.ID, "status": teams.StatusDone}, nil
}

func (h *controlHost) TeamHire(caller string, args map[string]any) (any, error) {
	t, err := h.teamForCaller(caller, argString(args, "teamId"))
	if err != nil {
		return nil, err
	}
	if t.LeadSessionID != caller {
		return nil, control.Fail("Only the lead can hire members.")
	}
	role := argString(args, "role")
	title := argString(args, "title")
	charter := argString(args, "charter")
	if role == "" || title == "" || charter == "" {
		return nil, control.Fail("Need role, title, and charter.")
	}
	adapterID := argString(args, "adapterId")
	if adapterID == "" {
		adapterID = h.app.defaultAdapterID()
	}
	name := title
	sess, err := h.app.createAgentSession(sessionlaunch.Spec{
		ProjectID: t.ProjectID,
		Name:      name,
		AdapterID: adapterID,
		View:      sessionlaunch.ViewChat,
		ParentID:  t.LeadSessionID,
		CreatedBy: "team",
	})
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	member := config.TeamMemberMeta{
		TeamID: t.ID, SessionID: sess.ID, Role: role, Name: name,
		AdapterID: adapterID, State: "active",
	}
	_ = h.app.store.Update(func(cfg *config.AppConfig) {
		cfg.TeamMembers = append(cfg.TeamMembers, member)
	})
	_ = h.app.submitPrompt(sess.ID, charter)
	if h.app.app != nil {
		h.app.emit("teams:changed")
		h.app.emit("sessions:changed")
	}
	return map[string]any{
		"ok": true, "memberId": sess.ID, "sessionId": sess.ID,
		"role": role, "title": title, "teamId": t.ID,
	}, nil
}

func (h *controlHost) AppExtensionGuide(caller string, args map[string]any) (any, error) {
	_ = caller
	_ = args
	return map[string]any{
		"guide": strings.TrimSpace(`
Qterm app extensions are folders with qterm-extension.json (manifestVersion 1).
Declare id, name, version, optional main (background), capabilities, and contributes
(sidebar, titleBar, bottomBar, settings, commands, agentTools).
Validate with app_extension_validate, install from a local folder or zip with
app_extension_install (the user must approve), then reload or read logs as needed.
`),
	}, nil
}

func appextSummary(info appext.Info) map[string]any {
	return map[string]any{
		"id": info.ID, "name": info.Name, "version": info.Version,
		"enabled": info.Enabled, "source": info.Source.Kind,
		"background": info.Background, "granted": info.Granted,
		"error": info.Error,
	}
}

func (h *controlHost) AppExtensionList(caller string, args map[string]any) (any, error) {
	_ = caller
	_ = args
	list := h.app.ListAppExtensions()
	out := make([]map[string]any, 0, len(list))
	for _, info := range list {
		out = append(out, appextSummary(info))
	}
	return out, nil
}

func (h *controlHost) AppExtensionValidate(caller string, args map[string]any) (any, error) {
	_ = caller
	path := argString(args, "path")
	if path == "" {
		return nil, control.Fail("Need a path.")
	}
	st, err := os.Stat(path)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	if !st.IsDir() {
		return nil, control.Fail("Validate expects an extension folder.")
	}
	mf, err := appext.ReadManifest(path)
	if err != nil {
		return map[string]any{"ok": false, "error": err.Error()}, nil
	}
	return map[string]any{
		"ok": true,
		"manifest": map[string]any{
			"id": mf.ID, "name": mf.Name, "version": mf.Version,
			"description": mf.Description, "main": mf.Main,
			"capabilities": mf.Capabilities,
		},
	}, nil
}

func (h *controlHost) AppExtensionInstall(caller string, args map[string]any) (any, error) {
	_ = caller
	if h.app.appext == nil {
		return nil, control.Fail("Extensions are not ready.")
	}
	url := argString(args, "url")
	path := argString(args, "path")
	if url == "" && path == "" {
		// Fall back to the interactive picker (user chooses the file).
		res := h.app.InstallAppExtension()
		return res, nil
	}
	if url != "" && path != "" {
		return nil, control.Fail("Pass a path or a url, not both.")
	}
	var res appext.InstallResult
	if url != "" {
		res = h.app.appext.Install(appext.InstallURL, url)
	} else {
		kind := appext.InstallFolder
		kindArg := argString(args, "kind")
		if strings.EqualFold(kindArg, "url") {
			res = h.app.appext.Install(appext.InstallURL, path)
		} else {
			if strings.EqualFold(kindArg, "zip") || strings.HasSuffix(strings.ToLower(path), ".zip") {
				kind = appext.InstallZip
			}
			res = h.app.appext.Install(kind, path)
		}
	}
	if !res.OK {
		return map[string]any{"ok": false, "error": res.Error}, nil
	}
	time.Sleep(800 * time.Millisecond)
	summary := map[string]any{"ok": true}
	if res.Extension != nil {
		summary["extension"] = appextSummary(*res.Extension)
		logs := h.app.AppExtensionLogs(res.Extension.ID)
		summary["logs"] = tailAppextLogs(logs, maxAppextLogTail)
	}
	return summary, nil
}

func (h *controlHost) ListExtensionAgentTools() []control.Tool {
	if h.app.appext == nil {
		return nil
	}
	listed := h.app.appext.ListAgentTools()
	out := make([]control.Tool, 0, len(listed))
	for _, t := range listed {
		schema := t.InputSchema
		if schema == nil {
			schema = map[string]any{"type": "object", "properties": map[string]any{}}
		}
		desc := t.Description
		if desc == "" {
			desc = "Extension tool " + t.Name
		}
		out = append(out, control.Tool{
			Name:        t.ToolName,
			Description: desc + " (from extension " + t.ExtensionID + ")",
			InputSchema: schema,
		})
	}
	return out
}

func (h *controlHost) RunExtensionAgentTool(tool string, args map[string]any) (any, error) {
	if h.app.appext == nil {
		return nil, control.Fail("Extensions are not ready.")
	}
	return h.app.appext.RunAgentTool(tool, args)
}

func (h *controlHost) AppExtensionReload(caller string, args map[string]any) (any, error) {
	_ = caller
	id := argString(args, "id")
	if id == "" {
		return nil, control.Fail("Need an extension id.")
	}
	if err := h.app.ReloadAppExtension(id); err != nil {
		return nil, control.Fail(err.Error())
	}
	time.Sleep(800 * time.Millisecond)
	var summary map[string]any
	for _, info := range h.app.ListAppExtensions() {
		if info.ID == id {
			summary = appextSummary(info)
			break
		}
	}
	logs := tailAppextLogs(h.app.AppExtensionLogs(id), maxAppextLogTail)
	return map[string]any{"ok": true, "extension": summary, "logs": logs}, nil
}

func (h *controlHost) AppExtensionLogs(caller string, args map[string]any) (any, error) {
	_ = caller
	id := argString(args, "id")
	if id == "" {
		return nil, control.Fail("Need an extension id.")
	}
	limit := maxAppextLogTail
	if v, ok := argFloat(args, "limit"); ok && v > 0 {
		limit = int(v)
	}
	return map[string]any{"id": id, "logs": tailAppextLogs(h.app.AppExtensionLogs(id), limit)}, nil
}

func tailAppextLogs(logs []appext.LogLine, limit int) []map[string]any {
	if limit <= 0 {
		limit = maxAppextLogTail
	}
	if len(logs) > limit {
		logs = logs[len(logs)-limit:]
	}
	out := make([]map[string]any, 0, len(logs))
	for _, line := range logs {
		out = append(out, map[string]any{"ts": line.TS, "level": line.Level, "text": line.Text})
	}
	return out
}

func (h *controlHost) ListMcpStatus(caller string, args map[string]any) (any, error) {
	_ = caller
	projectID := h.resolveProjectID(caller, argString(args, "projectId"))
	adapterID := argString(args, "adapterId")
	if adapterID == "" {
		if meta, ok := h.app.sessionMeta(caller); ok {
			adapterID = meta.AdapterID
			if adapterID == "" {
				adapterID = meta.AgentCLI
			}
		}
	}
	if adapterID == "" {
		adapterID = h.app.defaultAdapterID()
	}
	force := argBool(args, "force", false)
	return h.app.McpStatus(projectID, adapterID, force), nil
}

func (h *controlHost) ChatMcpServers(caller string, args map[string]any) (any, error) {
	_ = caller
	sid := argString(args, "sessionId")
	if sid == "" {
		return nil, control.Fail("Need a session id.")
	}
	return h.app.ChatMcpServers(sid), nil
}

func (h *controlHost) ReconnectMcp(caller string, args map[string]any) (any, error) {
	_ = caller
	sid := argString(args, "sessionId")
	name := argString(args, "name")
	if sid == "" || name == "" {
		return nil, control.Fail("Need sessionId and name.")
	}
	return h.app.ChatMcpReconnect(sid, name), nil
}
