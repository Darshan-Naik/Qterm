package acp

import (
	"regexp"
	"slices"
	"strings"
)

// callShape is one tool call under the names the timeline has verbs and icons
// for. The protocol leaves a tool's input to the agent, so each names the same
// things its own way: the ones the app can place are read into the names it
// uses, to the letter. Every other field stays in rest, for an approval to
// show too: what the user allows is all of what was sent.
type callShape struct {
	name    string
	summary string
	// input is what the timeline shows.
	input any
	// rest is every field of the call that input doesn't hold.
	rest map[string]any
	// edit: it is shown as its change rather than its output.
	edit bool
}

var (
	commandKeys = []string{"command", "CommandLine", "commandLine", "command_line", "cmd"}
	cwdKeys     = []string{"cwd", "Cwd", "WorkingDirectory", "working_directory"}
	pathKeys    = []string{
		"file_path", "path", "Path", "TargetFile", "target_file",
		"AbsolutePath", "absolute_path", "File", "file", "DirectoryPath",
	}
	oldTextKeys  = []string{"old_string", "Target", "oldText", "old_text", "old_str"}
	newTextKeys  = []string{"new_string", "Replacement", "newText", "new_text", "new_str"}
	contentKeys  = []string{"content", "Content", "file_text", "new_source"}
	editsKeys    = []string{"edits", "Edits"}
	unifiedKeys  = []string{"diff", "patch"}
	purposeKeys  = []string{"description", "Description", "toolSummary"}
	promptKeys   = []string{"Prompt", "prompt", "Task", "task", "Message", "message"}
	patternKeys  = []string{"pattern", "Pattern", "query", "Query", "SearchPattern"}
	addressKeys  = []string{"url", "Url", "URL", "query"}
	genericRunRE = regexp.MustCompile(`(?i)^(execute|run( a command)?|bash|shell|command|terminal)$`)
	mcpTitleRE   = regexp.MustCompile(`(?s)^Run mcp_([^_]+)_(.+)$`)
)

// callReader reads a call's input and keeps track of which fields went into
// what is shown. One counts as read only when its value is shown whole.
type callReader struct {
	input jsonValue
	read  map[string]bool
}

func (r callReader) take(key string) any {
	r.read[key] = true
	return r.input[key]
}

// text takes the first of keys holding a string that isn't empty.
func (r callReader) text(keys []string) string {
	for _, key := range keys {
		if s := asString(r.input[key]); s != "" {
			r.read[key] = true
			return s
		}
	}
	return ""
}

// keyOf is which of keys holds a string at all, without reading it.
func (r callReader) keyOf(keys []string) string {
	for _, key := range keys {
		if _, ok := r.input[key].(string); ok {
			return key
		}
	}
	return ""
}

// same marks a field that says what is already shown from elsewhere in the call.
func (r callReader) same(keys []string, value string) {
	for _, key := range keys {
		if s, ok := r.input[key].(string); ok && s == value {
			r.read[key] = true
		}
	}
}

// whole takes the input as it came, where the app has no names for its fields.
func (r callReader) whole() map[string]any {
	for key := range r.input {
		r.read[key] = true
	}
	return r.input
}

// rest is what wasn't read. A field named like one that is shown, holding
// something else, keeps its value under a name that says so.
func (r callReader) rest(shown any) map[string]any {
	taken := asRecord(shown)
	rest := map[string]any{}
	for key, value := range r.input {
		if r.read[key] || value == nil {
			continue
		}
		if _, clash := taken[key]; clash {
			key += " (as sent)"
		}
		rest[key] = value
	}
	return rest
}

func firstOf(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

func shapeOf(raw jsonValue) callShape {
	title := asString(raw["title"])
	from := callReader{input: asRecord(raw["rawInput"]), read: map[string]bool{}}
	shape := func(name, summary string, input any) callShape {
		return callShape{name: name, summary: summary, input: input, rest: from.rest(input)}
	}
	var locations []string
	for _, loc := range mapRecords(asArray(raw["locations"])) {
		if p := asString(loc["path"]); p != "" {
			locations = append(locations, p)
		}
	}
	path := func() string {
		if len(locations) == 0 {
			return from.text(pathKeys)
		}
		from.same(pathKeys, locations[0])
		return locations[0]
	}

	// A tool server's tool, as the timeline names those: mcp__<server>__<tool>.
	server, tool := []string{"ServerName", "serverName"}, []string{"ToolName", "toolName"}
	if firstString(from.input, server) != "" && firstString(from.input, tool) != "" {
		name := "mcp__" + from.text(server) + "__" + from.text(tool)
		for _, key := range []string{"Arguments", "arguments"} {
			args := from.input[key]
			if args == nil {
				continue
			}
			from.take(key)
			if fields, ok := args.(map[string]any); ok {
				return shape(name, "", fields)
			}
			// Arguments that aren't a set of fields are one, as they came.
			return shape(name, "", map[string]any{"arguments": args})
		}
		return shape(name, "", map[string]any{})
	}
	if m := mcpTitleRE.FindStringSubmatch(title); m != nil {
		return shape("mcp__"+m[1]+"__"+m[2], "", from.whole())
	}
	if subagentRE.MatchString(title) {
		prompt := from.text(promptKeys)
		if prompt == "" {
			return shape(agentTool, title, from.whole())
		}
		first, _, _ := strings.Cut(prompt, "\n")
		return shape(agentTool, first, map[string]any{"prompt": prompt})
	}

	switch asString(raw["kind"]) {
	case "execute":
		command := from.text(commandKeys)
		if command == "" && !genericRunRE.MatchString(strings.TrimSpace(title)) {
			command = title
		}
		if command == "" {
			return shape("Bash", title, from.whole())
		}
		input := map[string]any{"command": command}
		if cwd := from.text(cwdKeys); cwd != "" {
			input["cwd"] = cwd
		}
		// What it is for, in the agent's words.
		if key := from.keyOf(purposeKeys); key != "" {
			input["description"] = from.take(key)
		}
		return shape("Bash", command, input)
	case "edit":
		name, summary, input := editShape(from, mapRecords(asArray(raw["content"])), path, title)
		out := shape(name, summary, input)
		out.edit = true
		return out
	case "delete", "move":
		file := path()
		input := from.whole()
		if len(input) == 0 {
			input = pathsInput("path", locations)
		}
		name := title
		if name == "" {
			name = map[string]string{"delete": "Delete", "move": "Move"}[asString(raw["kind"])]
		}
		return shape(name, firstOf(strings.Join(locations, ", "), file), input)
	case "read":
		file := path()
		if file == "" {
			return shape("Read", title, from.whole())
		}
		return shape("Read", file, map[string]any{"file_path": file})
	case "search":
		pattern := from.text(patternKeys)
		if pattern == "" {
			return shape("Grep", title, from.whole())
		}
		return shape("Grep", firstOf(title, pattern), map[string]any{"pattern": pattern})
	case "fetch":
		url := from.text(addressKeys)
		if url == "" {
			return shape("WebFetch", title, from.whole())
		}
		return shape("WebFetch", url, map[string]any{"url": url})
	}
	input := from.whole()
	if len(input) == 0 {
		input = pathsInput("path", locations)
	}
	return shape(firstOf(title, "Tool"), "", input)
}

// pathsInput names the files a call says it is about when it has no input.
func pathsInput(key string, paths []string) map[string]any {
	input := map[string]any{}
	if len(paths) > 0 {
		input[key] = paths[0]
	}
	if len(paths) > 1 {
		input["files"] = paths
	}
	return input
}

// editShape is an edit as its change: from the diffs that come with it, or
// from its input, where agents often have it before it runs.
func editShape(from callReader, content []jsonValue, path func() string, title string) (name, summary string, input map[string]any) {
	var diffs []jsonValue
	var paths []string
	for _, entry := range content {
		if asString(entry["type"]) != "diff" {
			continue
		}
		diffs = append(diffs, entry)
		if p := asString(entry["path"]); p != "" && !slices.Contains(paths, p) {
			paths = append(paths, p)
		}
	}
	file := ""
	if len(paths) > 0 {
		file = paths[0]
		from.same(pathKeys, file)
	} else {
		file = path()
	}
	name, summary = "Edit", firstOf(strings.Join(paths, ", "), firstOf(file, title))
	input = map[string]any{}
	if file != "" {
		input["file_path"] = file
	}
	switch {
	case len(paths) > 1:
		changes := make([]any, len(diffs))
		for i, d := range diffs {
			changes[i] = map[string]any{"path": asString(d["path"]), "oldText": asString(d["oldText"]), "newText": asString(d["newText"])}
		}
		input["files"], input["fileChanges"] = paths, changes
	case len(diffs) == 1 && diffs[0]["oldText"] == nil:
		name = "Write"
		text := asString(diffs[0]["newText"])
		from.same(contentKeys, text)
		input["content"] = text
	case len(diffs) == 1:
		before, after := asString(diffs[0]["oldText"]), asString(diffs[0]["newText"])
		from.same(oldTextKeys, before)
		from.same(newTextKeys, after)
		input["old_string"], input["new_string"] = before, after
	case len(diffs) > 1:
		edits := make([]any, len(diffs))
		for i, d := range diffs {
			edits[i] = map[string]any{"old_string": asString(d["oldText"]), "new_string": asString(d["newText"])}
		}
		input["edits"] = edits
	default:
		name = editFromInput(from, input)
	}
	return name, summary, input
}

func editFromInput(from callReader, input map[string]any) (name string) {
	before, after := from.keyOf(oldTextKeys), from.keyOf(newTextKeys)
	if before != "" && after != "" {
		input["old_string"], input["new_string"] = from.take(before), from.take(after)
		return "Edit"
	}
	for _, key := range editsKeys {
		if list := asArray(from.input[key]); len(list) > 0 {
			from.take(key)
			edits := make([]any, len(list))
			for i, entry := range list {
				edits[i] = editEntry(entry)
			}
			input["edits"] = edits
			return "Edit"
		}
	}
	if key := from.keyOf(contentKeys); key != "" {
		input["content"] = from.take(key)
		if before == "" {
			return "Write"
		}
		return "Edit"
	}
	if key := from.keyOf(unifiedKeys); key != "" && asString(from.input[key]) != "" {
		input["diff"] = from.take(key)
		return "Edit"
	}
	for key, value := range from.whole() {
		if _, named := input[key]; !named {
			input[key] = value
		}
	}
	return "Edit"
}

// editEntry is one edit of a list under the app's names. Whatever else is on
// it (a "replace all") stays on it.
func editEntry(entry any) any {
	edit, ok := entry.(map[string]any)
	if !ok {
		return entry
	}
	r := callReader{input: edit, read: map[string]bool{}}
	before, after := r.keyOf(oldTextKeys), r.keyOf(newTextKeys)
	if before == "" || after == "" {
		return entry
	}
	out := map[string]any{"old_string": r.take(before), "new_string": r.take(after)}
	for key, value := range r.rest(out) {
		out[key] = value
	}
	return out
}
