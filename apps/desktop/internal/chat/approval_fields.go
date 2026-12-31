package chat

import (
	"slices"
	"strings"
)

// What the app knows of the fields a request carries, by tool. What is shown
// is what will run: a field with no name here is still part of the request,
// so it is pointed out rather than left out.

var (
	shellFields  = []string{"command", "description", "cwd", "timeout", "run_in_background"}
	changeFields = []string{
		"file_path", "notebook_path", "path", "files", "old_string", "new_string", "replace_all",
		"edits", "content", "fileChanges", "diffs", "diff", "moves", "grantRoot",
	}
	agentFields = []string{"description", "prompt", "subagent_type", "model", "run_in_background"}

	// lookupFields are the tools that only look something up, each with the
	// fields that can't make it do anything else.
	lookupFields = map[string][]string{
		"Read": {"file_path", "offset", "limit", "pages", "description"},
		"Glob": {"pattern", "path", "description"},
		"Grep": {
			"pattern", "path", "glob", "type", "output_mode", "-i", "-n", "-A", "-B", "-C", "context",
			"head_limit", "offset", "multiline", "description",
		},
		"LS":           {"path", "ignore", "description"},
		"NotebookRead": {"notebook_path", "cell_id", "description"},
		"WebFetch":     {"url", "prompt", "description"},
		"WebSearch":    {"query", "allowed_domains", "blocked_domains", "description"},
	}

	// knownFields are the fields this app knows the meaning of. A tool that
	// isn't here (a tool server's, an agent's own) has none.
	knownFields = map[string][]string{
		"Bash": shellFields, "PowerShell": shellFields, "Monitor": shellFields,
		"Edit": changeFields, "MultiEdit": changeFields, "Write": changeFields,
		"NotebookEdit": append(slices.Clone(changeFields), "cell_id", "new_source", "cell_type", "edit_mode"),
		"Agent":        agentFields, "Task": agentFields,
		"Permissions": {"network", "fileSystem", "cwd"},
	}

	// entryFields are what one change in a list of them is made of.
	entryFields = []string{
		"path", "kind", "movePath", "old_string", "new_string", "oldText", "newText", "diff", "replace_all",
	}
	changeLists = []string{"edits", "fileChanges", "diffs"}
)

func plainValue(v any) bool {
	switch v := v.(type) {
	case nil, string, bool, float64, int:
		return true
	case []string:
		return true
	case []any:
		return !slices.ContainsFunc(v, func(e any) bool { _, ok := e.(string); return !ok })
	}
	return false
}

// LooksOnly reports whether a call can only look something up: a lookup tool
// with at least one field, every one of them known and harmless. A side chat
// lets such a call through unasked, so it must never be a guess.
func LooksOnly(tool string, input any) bool {
	allowed := lookupFields[tool]
	args, _ := input.(map[string]any)
	if allowed == nil || len(args) == 0 {
		return false
	}
	for key, value := range args {
		if !slices.Contains(allowed, key) || !plainValue(value) {
			return false
		}
	}
	return true
}

func isNumber(v any) bool {
	switch v.(type) {
	case float64, int:
		return true
	}
	return false
}

// unknownFields are the names of the fields the app doesn't know: the
// request's own, then those on one of the changes it lists.
func (a Approval) unknownFields() []string {
	args, _ := a.Input.(map[string]any)
	if a.Form != nil || len(a.Questions) > 0 {
		return nil
	}
	known := knownFields[a.ToolName]
	if known == nil {
		known = lookupFields[a.ToolName]
	}
	var out []string
	add := func(key string) {
		if !slices.Contains(out, key) {
			out = append(out, key)
		}
	}
	for _, key := range sortedKeys(args) {
		if !slices.Contains(known, key) && !slices.Contains(a.Harmless, key) {
			add(key)
		}
	}
	for _, list := range changeLists {
		for _, entry := range records(args[list]) {
			for _, key := range sortedKeys(entry) {
				if !slices.Contains(entryFields, key) {
					add(key)
				}
			}
		}
	}
	return out
}

func records(v any) []map[string]any {
	switch v := v.(type) {
	case []map[string]any:
		return v
	case []any:
		out := make([]map[string]any, 0, len(v))
		for _, e := range v {
			if m, ok := e.(map[string]any); ok {
				out = append(out, m)
			}
		}
		return out
	}
	return nil
}

// Inspected is the request with everything about it that has to be pointed
// out, for whatever shows it: the chat, the notch, a bot's popover, a banner.
func (a Approval) Inspected() Approval {
	args, _ := a.Input.(map[string]any)
	// An agent's word that a field is harmless counts for a plain number only.
	a.Harmless = slices.DeleteFunc(slices.Clone(a.Harmless), func(key string) bool { return !isNumber(args[key]) })
	a.Unknown = a.unknownFields()

	var f oddFinder
	f.text(a.Title, false)
	f.text(a.Reason, false)
	f.value(a.Input, false)
	f.text(a.Diff, true)
	for _, c := range a.Changes {
		f.text(c.Name, false)
		f.text(c.From, c.Text)
		f.text(c.To, c.Text)
	}
	if a.Plan != nil {
		f.text(a.Plan.Text, true)
		f.text(a.Plan.FilePath, false)
	}
	f.value(a.Questions, false)
	if a.Form != nil {
		f.value(a.Form, false)
	}
	a.Odd = f.found
	return a
}

// YesOrNo reports whether an allow or a deny answers it. A question, a plan
// and a form need the chat's own card.
func (a Approval) YesOrNo() bool {
	if a.Plan != nil || a.Form != nil || len(a.Questions) > 0 {
		return false
	}
	args, _ := a.Input.(map[string]any)
	plan, _ := args["plan"].(string)
	return strings.TrimSpace(plan) == ""
}

// BannerShowsAllChanges reports whether a macOS notification banner holds every
// change in the request. Free-text changes are omitted from the plain-text
// banner, and more than a few lines would be clipped by macOS.
func (a Approval) BannerShowsAllChanges() bool {
	if len(a.Changes) > 3 {
		return false
	}
	return !slices.ContainsFunc(a.Changes, func(c ApprovalChange) bool { return c.Text })
}

// Banner is the request in plain text, for a notification: what is asked, why,
// and what those lines can't show, so nothing about it goes unsaid.
func (a Approval) Banner() string {
	args, _ := a.Input.(map[string]any)
	why := strings.TrimSpace(a.Reason)
	if why == "" {
		why, _ = args["description"].(string)
		why = strings.TrimSpace(why)
	}
	lines := []string{a.Title, why}
	for _, c := range a.Changes {
		if !c.Text {
			from, to := c.From, c.To
			if from == "" {
				from = "nothing"
			}
			if to == "" {
				to = "nothing"
			}
			lines = append(lines, c.Name+": "+from+" → "+to)
		}
	}
	if slices.ContainsFunc(a.Odd, func(o OddText) bool { return o.Label != "" }) {
		lines = append(lines, "Hidden characters")
	}
	if a.YesOrNo() && len(a.Unknown) > 0 {
		lines = append(lines, "Also sets "+strings.Join(a.Unknown, ", "))
	}
	return strings.Join(slices.DeleteFunc(lines, func(s string) bool { return s == "" }), "\n")
}
