package main

import (
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"qterm/internal/agentcli"
	"qterm/internal/appext"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/project"
)

const (
	maxPastSessions    = 30
	maxProblemFiles    = 10
	maxProblemsPerFile = 50
	maxAppextLogTail   = 40
	reopenedNameMax    = 48
)

func (h *controlHost) FindPastSessions(caller string, args map[string]any) (any, error) {
	_ = caller
	query := argString(args, "query")
	adapterID := argString(args, "adapterId")
	// Every project, unless one is named.
	projectID := argString(args, "projectId")

	var cwdFilter string
	if projectID != "" && projectID != project.HomeID {
		if p, ok := h.app.projects.Get(projectID); ok {
			cwdFilter = strings.TrimRight(p.Path, string(os.PathSeparator))
		}
	}

	hist := h.app.ListAgentSessions(query, adapterID)
	var sessions []config.SessionMeta
	if h.app.store != nil {
		sessions = h.app.store.Get().Sessions
	}
	liveByResume := sessionsByConversation(sessions, false)
	archivedByResume := sessionsByConversation(sessions, true)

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
			r.Link = sessionLink(live.ID, live.Name)
		} else if arch, ok := archivedByResume[s.ID]; ok {
			r.Archived = true
			r.OpenSessionID = arch.ID
			r.ProjectID = arch.ProjectID
			r.Link = sessionLink(arch.ID, arch.Name)
		}
		if r.ProjectID == "" {
			r.ProjectID = h.app.projectOfFolder(s.Cwd)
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
	for _, s := range h.app.store.Get().Sessions {
		if s.AgentSessionID != conversationID {
			continue
		}
		out := map[string]any{"ok": true, "conversationId": conversationID, "projectId": normProjectID(s.ProjectID)}
		if s.Archived {
			dto, err := h.app.UnarchiveSession(s.ID)
			if err != nil {
				return nil, control.Fail(err.Error())
			}
			out["restoredFromArchive"] = true
			s.ID, s.Name = dto.ID, dto.Name
		} else {
			out["alreadyOpen"] = true
		}
		out["sessionId"], out["name"], out["link"] = s.ID, s.Name, sessionLink(s.ID, s.Name)
		return out, nil
	}

	// Only a conversation an agent has on record: a session made on an id it
	// doesn't know opens empty.
	hits := h.app.ListAgentSessions(conversationID, argString(args, "adapterId"))
	i := slices.IndexFunc(hits, func(s agentcli.AgentSession) bool { return s.ID == conversationID })
	if i < 0 {
		return nil, control.Fail(fmt.Sprintf("No conversation %q. Use find_past_sessions to see what there is.", conversationID))
	}
	found := hits[i]
	projectID := argString(args, "projectId")
	if err := h.knownProject(projectID); err != nil {
		return nil, err
	}
	if projectID == "" {
		projectID = h.app.projectOfFolder(found.Cwd)
	}
	name := argString(args, "name")
	if name == "" {
		name = shorten(strings.Join(strings.Fields(found.Title), " "), reopenedNameMax)
	}
	dto, err := h.app.reopenConversation(found, normProjectID(projectID), name)
	if err != nil {
		return nil, control.Fail(err.Error())
	}
	return map[string]any{
		"ok": true, "sessionId": dto.ID, "name": dto.Name, "conversationId": conversationID,
		"projectId": normProjectID(dto.ProjectID), "adapterId": found.CLI, "link": sessionLink(dto.ID, dto.Name),
	}, nil
}

func shorten(s string, limit int) string {
	if r := []rune(s); len(r) > limit {
		return strings.TrimSpace(string(r[:limit-1])) + "…"
	}
	return s
}

func (h *controlHost) ReadProblems(caller string, args map[string]any) (any, error) {
	projectID := h.resolveProjectID(caller, argString(args, "projectId"))
	if projectID == "" || projectID == project.HomeID {
		return nil, control.Fail("Open a project first; Home has no language servers.")
	}
	// An agent in a worktree asks about the files it has in front of it.
	checkout := projectID
	if meta, ok := h.app.sessionMeta(caller); ok && meta.ProjectID == projectID {
		checkout = checkoutID(projectID, h.app.sessionWorktree(projectID, meta.Cwd))
	}
	root, ok := h.app.checkoutRoot(checkout)
	if !ok {
		return nil, control.Fail("Project not found.")
	}
	root = filepath.Clean(root)
	relative := func(abs string) string {
		if rel, err := filepath.Rel(root, abs); err == nil && !strings.HasPrefix(rel, "..") {
			return rel
		}
		return abs
	}
	var paths []string
	if raw, ok := args["paths"].([]any); ok {
		for _, v := range raw {
			if s, ok := v.(string); ok && strings.TrimSpace(s) != "" {
				paths = append(paths, strings.TrimSpace(s))
			}
		}
	}
	if len(paths) == 0 {
		if h.app.lsp == nil {
			return map[string]any{"files": []any{}}, nil
		}
		events := h.app.lsp.KnownProblems(checkout, nil)
		files := make([]map[string]any, 0, len(events))
		for _, ev := range events {
			view := problemsView(ev.Diagnostics)
			if view["problems"] == nil {
				continue
			}
			view["path"] = relative(filepath.Clean(lspURIPath(ev.URI)))
			files = append(files, view)
		}
		return map[string]any{"files": files}, nil
	}
	if len(paths) > maxProblemFiles {
		return nil, control.Fail("At most " + strconv.Itoa(maxProblemFiles) + " files at a time.")
	}
	m := h.app.ensureLSP()
	files := make([]map[string]any, 0, len(paths))
	// One at a time: a server asked about many files at once answers slowly
	// for all of them.
	for _, p := range paths {
		abs := p
		if !filepath.IsAbs(abs) {
			abs = filepath.Join(root, abs)
		}
		abs = filepath.Clean(abs)
		if abs != root && !strings.HasPrefix(abs, root+string(os.PathSeparator)) {
			return nil, control.Fail(`"` + p + `" is outside the project.`)
		}
		res := m.CheckFile(checkout, root, abs)
		if !res.Checked {
			files = append(files, map[string]any{"path": relative(abs), "checked": false, "reason": res.Reason})
			continue
		}
		view := problemsView(res.Diagnostics)
		if view["problems"] == nil {
			view["problems"] = []map[string]any{}
		}
		view["path"] = relative(abs)
		view["checked"] = true
		files = append(files, view)
	}
	return map[string]any{"files": files}, nil
}

// lspURIPath is a file URI's decoded path.
func lspURIPath(uri string) string {
	if u, err := url.Parse(uri); err == nil && u.Scheme == "file" {
		return u.Path
	}
	return strings.TrimPrefix(uri, "file://")
}

// problemsView counts and lists a file's diagnostics, errors first and the
// list capped (so errors are what's kept). "problems" is nil when empty.
func problemsView(diags []interface{}) map[string]any {
	var problems []map[string]any
	errorsN, warningsN := 0, 0
	for _, d := range diags {
		m, _ := d.(map[string]any)
		if m == nil {
			continue
		}
		msg, _ := m["message"].(string)
		if mm, ok := m["message"].(map[string]any); ok {
			msg, _ = mm["value"].(string)
		}
		if strings.TrimSpace(msg) == "" {
			continue
		}
		sev := severityRank(m["severity"])
		if _, ok := m["severity"]; !ok {
			sev = 1
		}
		entry := map[string]any{"severity": severityLabel(sev), "message": msg}
		if rng, ok := m["range"].(map[string]any); ok {
			if start, ok := rng["start"].(map[string]any); ok {
				// 1-based, as editors show them.
				entry["line"] = intOf(start["line"]) + 1
				entry["column"] = intOf(start["character"]) + 1
			}
		}
		if src, ok := m["source"].(string); ok && src != "" {
			entry["source"] = src
		}
		switch c := m["code"].(type) {
		case string:
			entry["code"] = c
		case float64:
			entry["code"] = strconv.Itoa(int(c))
		}
		problems = append(problems, entry)
		if sev <= 1 {
			errorsN++
		} else if sev == 2 {
			warningsN++
		}
	}
	sort.SliceStable(problems, func(i, j int) bool {
		a, b := severityRank(problems[i]["severity"]), severityRank(problems[j]["severity"])
		if a != b {
			return a < b
		}
		return intOf(problems[i]["line"]) < intOf(problems[j]["line"])
	})
	if len(problems) > maxProblemsPerFile {
		problems = problems[:maxProblemsPerFile]
	}
	out := map[string]any{"errors": errorsN, "warnings": warningsN}
	if len(problems) > 0 {
		out["problems"] = problems
	}
	return out
}

func intOf(v any) int {
	switch t := v.(type) {
	case float64:
		return int(t)
	case int:
		return t
	}
	return 0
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

func (h *controlHost) AppExtensionGuide(caller string, args map[string]any) (any, error) {
	_ = caller
	_ = args
	out := map[string]any{"guide": appext.Guide}
	if h.app.appext != nil {
		out["methods"] = h.app.appext.Host().Methods()
	}
	if dir, err := appext.WriteStarter(h.app.store.DataDir()); err == nil {
		out["starterDir"] = dir
	}
	return out, nil
}

func appextSummary(info appext.Info) map[string]any {
	out := map[string]any{
		"id": info.ID, "name": info.Name, "version": info.Version,
		"enabled": info.Enabled, "source": info.Source.Kind,
		"background": info.Background, "granted": info.Granted,
		"pending": info.Pending, "error": info.Error,
	}
	if info.Paused {
		// The user has every extension held off: none runs until they turn
		// them on.
		out["allExtensionsOff"] = true
	}
	return out
}

func (h *controlHost) AppExtensionList(caller string, args map[string]any) (any, error) {
	_ = caller
	_ = args
	list := h.app.ListAppExtensions()
	installed := make([]map[string]any, 0, len(list))
	have := map[string]bool{}
	for _, info := range list {
		installed = append(installed, appextSummary(info))
		have[info.ID] = true
	}
	// What the catalog has that isn't installed: install with {catalog: folder}.
	available := []map[string]any{}
	catalog := h.app.ListAppExtensionCatalog(false)
	for _, e := range catalog.Entries {
		if have[e.Manifest.ID] {
			continue
		}
		available = append(available, map[string]any{
			"catalog": e.Folder, "id": e.Manifest.ID, "name": e.Manifest.Name,
			"version": e.Manifest.Version, "description": e.Manifest.Description,
			"capabilities": e.Manifest.Capabilities,
		})
	}
	out := map[string]any{"installed": installed, "available": available}
	if catalog.Error != "" {
		out["catalogError"] = catalog.Error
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
	mf, err := appext.Validate(path)
	if err != nil {
		return map[string]any{"ok": false, "error": err.Error()}, nil
	}
	out := map[string]any{
		"ok": true,
		"manifest": map[string]any{
			"id": mf.ID, "name": mf.Name, "version": mf.Version,
			"description": mf.Description, "main": mf.Main,
			"capabilities": mf.Capabilities, "contributes": mf.Contributes.WithoutEditorThemes(),
		},
	}
	if len(mf.Warnings) > 0 {
		out["warnings"] = mf.Warnings
	}
	return out, nil
}

func (h *controlHost) AppExtensionInstall(caller string, args map[string]any) (any, error) {
	_ = caller
	if h.app.appext == nil {
		return nil, control.Fail("Extensions are not ready.")
	}
	url := argString(args, "url")
	path := argString(args, "path")
	catalog := argString(args, "catalog")
	given := 0
	for _, v := range []string{url, path, catalog} {
		if v != "" {
			given++
		}
	}
	if given == 0 {
		return nil, control.Fail("Pass a path, a url, or a catalog folder.")
	}
	if given > 1 {
		return nil, control.Fail("Pass only one of path, url or catalog.")
	}
	req := appext.InstallRequest{Origin: appext.OriginAgent}
	switch {
	case catalog != "":
		req.Kind, req.Location = appext.InstallCatalog, catalog
	case url != "" || strings.EqualFold(argString(args, "kind"), "url"):
		req.Kind, req.Location = appext.InstallURL, url+path
	case strings.EqualFold(argString(args, "kind"), "zip") || strings.HasSuffix(strings.ToLower(path), ".zip"):
		req.Kind, req.Location = appext.InstallZip, path
	default:
		req.Kind, req.Location, req.Link = appext.InstallFolder, path, argBool(args, "link", false)
	}
	res := h.app.appext.Install(req)
	if !res.OK {
		return map[string]any{"ok": false, "installed": false, "error": res.Error}, nil
	}
	if !res.Installed {
		return map[string]any{"ok": true, "installed": false, "message": "The user declined the install."}, nil
	}
	time.Sleep(800 * time.Millisecond)
	summary := map[string]any{"ok": true, "installed": true}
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

func (h *controlHost) RunExtensionAgentTool(caller, tool string, args map[string]any) (any, error) {
	if h.app.appext == nil {
		return nil, control.Fail("Extensions are not ready.")
	}
	from := appext.ToolCaller{SessionID: caller}
	if meta, ok := h.app.sessionMeta(caller); ok {
		from.ProjectID, from.Cwd = &meta.ProjectID, &meta.Cwd
	}
	return h.app.appext.RunAgentTool(tool, args, from)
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
