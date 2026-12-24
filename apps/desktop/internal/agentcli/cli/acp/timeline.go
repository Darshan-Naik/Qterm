package acp

import (
	"regexp"
	"slices"
	"strings"
	"sync"

	"qterm/internal/chat"
	"qterm/internal/chatimage"
)

// READ_ONLY_KINDS are tool kinds that only look; everything else may change something.
var readOnlyKinds = map[string]struct{}{
	"read": {}, "search": {}, "fetch": {}, "think": {},
}

// IsReadOnlyKind reports whether an ACP tool kind only inspects state.
func IsReadOnlyKind(kind string) bool {
	_, ok := readOnlyKinds[kind]
	return ok
}

const (
	instructionsOpen  = "<qterm-instructions>"
	instructionsClose = "</qterm-instructions>"
	resultKept        = 20_000
)

var instructionsRE = regexp.MustCompile(instructionsOpen + `[\s\S]*?` + instructionsClose + `\s*`)
var subagentRE = regexp.MustCompile(`(?i)\b(start_subagent|invoke_subagent|manage_subagents)\b`)

// agentTool is what a call that hands work to a sub-agent is named.
const agentTool = "Agent"

// timeline turns the agent's `session/update` stream into chat items.
// Messages and thoughts come as chunks with no id of their own, so a run of
// chunks of one kind is one item, closed by anything else arriving. Tool
// calls are announced once and then updated by id with only the fields that
// changed, so each is kept whole here and sent again.
type timeline struct {
	emit        func(chat.Item)
	includeUser bool
	idPrefix    string

	mu    sync.Mutex
	seq   int
	turn  int
	open  *segment
	tools map[string]jsonValue
	tasks []chat.PlanStep
}

type segment struct {
	kind string // user | assistant | thinking
	id   string
	text string
}

func newTimeline(emit func(chat.Item), includeUser bool, idPrefix string) *timeline {
	return &timeline{
		emit:        emit,
		includeUser: includeUser,
		idPrefix:    idPrefix,
		tools:       map[string]jsonValue{},
	}
}

func (t *timeline) nextID(what string) string {
	t.seq++
	return t.idPrefix + ":" + what + ":" + itoa(t.seq)
}

// split starts a new item for whatever streams next: something else was put
// in the timeline.
func (t *timeline) split() {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.closeSegment()
}

func (t *timeline) closeSegment() {
	if t.open != nil {
		t.emitSegment(false)
	}
	t.open = nil
}

func (t *timeline) emitSegment(streaming bool) {
	text := t.open.text
	if t.open.kind == "user" {
		text = strings.TrimSpace(instructionsRE.ReplaceAllString(text, ""))
		streaming = false
	}
	if text != "" {
		t.emit(chat.Item{Kind: t.open.kind, ID: t.open.id, Text: text, Streaming: streaming})
	}
}

func (t *timeline) chunk(kind string, content any) {
	block := asRecord(content)
	text := ""
	if asString(block["type"]) == "text" {
		text = asString(block["text"])
	}
	if text == "" {
		return
	}
	if kind == "user" && (t.open == nil || t.open.kind != "user") {
		t.turn++
	}
	if t.open == nil || t.open.kind != kind {
		t.closeSegment()
		t.open = &segment{kind: kind, id: t.nextID(kind)}
	}
	t.open.text += text
	t.emitSegment(true)
}

// mergeTool folds an update into what is known of a call: only the fields it
// carries replace what was there.
func (t *timeline) mergeTool(raw jsonValue) jsonValue {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.mergeToolLocked(raw)
}

func (t *timeline) mergeToolLocked(raw jsonValue) jsonValue {
	id := asString(raw["toolCallId"])
	merged := jsonValue{}
	for k, v := range t.tools[id] {
		merged[k] = v
	}
	for k, v := range raw {
		if v != nil {
			merged[k] = v
		}
	}
	t.tools[id] = merged
	return merged
}

// tool is all that is known of a call so far. Never written to after: a
// change makes a new one.
func (t *timeline) tool(id string) jsonValue {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.tools[id]
}

// apply handles one session/update. Returns false for kinds the caller must handle.
func (t *timeline) apply(update jsonValue) bool {
	// Something the agent replays from earlier, not news: the app already
	// shows it.
	if !t.includeUser && asBool(asRecord(update["_meta"])["isReplay"]) {
		return true
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	switch asString(update["sessionUpdate"]) {
	case "user_message_chunk":
		if t.includeUser {
			t.chunk("user", update["content"])
		}
		return true
	case "agent_message_chunk":
		t.chunk("assistant", update["content"])
		return true
	case "agent_thought_chunk":
		t.chunk("thinking", update["content"])
		return true
	case "tool_call", "tool_call_update":
		if asString(update["toolCallId"]) == "" {
			return true
		}
		t.closeSegment()
		merged := t.mergeToolLocked(update)
		if planItem, ok := t.planFromTool(merged); ok {
			t.emit(planItem)
			return true
		}
		t.emit(toToolItem(merged))
		return true
	case "plan":
		t.closeSegment()
		if steps := planStepsFromEntries(asArray(update["entries"])); len(steps) > 0 {
			t.tasks = steps
			t.emit(t.makePlanItem(steps))
		}
		return true
	default:
		return false
	}
}

// commandRunning: a command the agent started is still going.
func (t *timeline) commandRunning() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, tool := range t.tools {
		if st := asString(tool["status"]); asString(tool["kind"]) == "execute" && st != "completed" && st != "failed" {
			return true
		}
	}
	return false
}

// endTurn: what was streaming is complete.
func (t *timeline) endTurn() {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.closeSegment()
	t.tasks = nil
	t.turn++
}

func (t *timeline) makePlanItem(steps []chat.PlanStep) chat.Item {
	cp := make([]chat.PlanStep, len(steps))
	copy(cp, steps)
	return chat.Item{
		Kind:   "plan",
		ID:     t.idPrefix + ":plan:" + itoa(t.turn),
		Name:   "Tasks",
		Status: planItemStatus(cp),
		Steps:  cp,
	}
}

func (t *timeline) planFromTool(raw jsonValue) (chat.Item, bool) {
	input := asRecord(raw["rawInput"])
	if steps := checklistStepsOf(raw, input); len(steps) > 0 {
		t.tasks = steps
		return t.makePlanItem(steps), true
	}
	if steps, ok := t.applyIncrementalTask(raw, input); ok {
		return t.makePlanItem(steps), true
	}
	return chat.Item{}, false
}

// toToolItem is one tool call, as it stands, as a timeline item. Tools take
// the names the timeline already has verbs and icons for.
func toToolItem(raw jsonValue) chat.Item {
	title := asString(raw["title"])
	input := asRecord(raw["rawInput"])
	content := mapRecords(asArray(raw["content"]))
	item := chat.Item{Kind: "tool", ID: asString(raw["toolCallId"]), Status: "running", Input: raw["rawInput"]}
	switch {
	case asString(raw["status"]) == "failed" || (asString(raw["status"]) == "completed" && failedExit(raw)):
		item.Status = "error"
	case asString(raw["status"]) == "completed":
		item.Status = "done"
	}
	item.Result = tail(outputOf(raw, content))
	item.Images = resultImages(content)

	if mcp := mcpToolOf(raw, input); mcp != nil {
		item.Name = mcp.name
		item.Input = mcp.input
		return item
	}
	if subagentRE.MatchString(title) {
		prompt := firstString(input, []string{"Prompt", "prompt", "Task", "task", "Message", "message"})
		item.Name, item.Summary = agentTool, title
		if prompt != "" {
			item.Summary, _, _ = strings.Cut(prompt, "\n")
			item.Input = map[string]any{"prompt": prompt}
		}
		return item
	}
	path := firstString(input, pathKeys)
	for _, loc := range mapRecords(asArray(raw["locations"])) {
		if p := asString(loc["path"]); p != "" {
			path = p
			break
		}
	}
	or := func(a, b string) string {
		if a != "" {
			return a
		}
		return b
	}
	switch asString(raw["kind"]) {
	case "execute":
		command := or(firstString(input, commandKeys), title)
		item.Name, item.Summary, item.Input = "Bash", command, map[string]any{"command": command}
	case "edit":
		return editItem(item, content, path, title)
	case "read":
		item.Name, item.Summary = "Read", or(path, title)
		if path != "" {
			item.Input = map[string]any{"file_path": path}
		}
	case "search":
		pattern := or(firstString(input, []string{"pattern", "Pattern", "query", "Query", "SearchPattern"}), title)
		item.Name, item.Summary, item.Input = "Grep", or(title, pattern), map[string]any{"pattern": pattern}
	case "fetch":
		url := or(firstString(input, []string{"url", "Url", "URL", "query"}), title)
		item.Name, item.Summary, item.Input = "WebFetch", url, map[string]any{"url": url}
	default:
		item.Name = or(title, "Tool")
	}
	return item
}

// editItem shows an edit as its change rather than its output, unless it
// failed: then the output says why.
func editItem(item chat.Item, content []jsonValue, path, title string) chat.Item {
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
	if len(paths) > 0 {
		path = paths[0]
	}
	item.Name, item.Summary = "Edit", title
	if item.Status != "error" {
		item.Result = ""
	}
	if len(paths) > 0 {
		item.Summary = strings.Join(paths, ", ")
	} else if path != "" {
		item.Summary = path
	}
	input := map[string]any{"file_path": path}
	switch {
	case len(paths) > 1:
		input["files"] = paths
	case len(diffs) == 1 && diffs[0]["oldText"] == nil:
		item.Name = "Write"
		input["content"] = asString(diffs[0]["newText"])
	case len(diffs) == 1:
		input["old_string"], input["new_string"] = asString(diffs[0]["oldText"]), asString(diffs[0]["newText"])
	case len(diffs) > 1:
		edits := make([]any, len(diffs))
		for i, d := range diffs {
			edits[i] = map[string]any{"old_string": asString(d["oldText"]), "new_string": asString(d["newText"])}
		}
		input["edits"] = edits
	}
	item.Input = input
	return item
}

// resultImages is the pictures a call handed back.
func resultImages(content []jsonValue) []string {
	var blocks []any
	for _, entry := range content {
		if asString(entry["type"]) == "content" {
			blocks = append(blocks, entry["content"])
		}
	}
	return chatimage.FromContent(blocks)
}

var commandKeys = []string{"command", "CommandLine", "commandLine", "command_line", "cmd"}
var pathKeys = []string{
	"file_path", "path", "Path", "TargetFile", "target_file",
	"AbsolutePath", "absolute_path", "File", "file", "DirectoryPath",
}

func failedExit(raw jsonValue) bool {
	output := asRecord(raw["rawOutput"])
	code := output["exitCode"]
	if code == nil {
		code = output["exit_code"]
	}
	n, ok := asInt(code)
	return ok && n != 0
}

func normalizePlanStatus(s string) string {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "completed", "done":
		return "done"
	case "in_progress", "in-progress", "running", "active":
		return "in_progress"
	case "failed", "error":
		return "failed"
	case "skipped", "cancelled", "canceled":
		return "skipped"
	default:
		return "pending"
	}
}

func planItemStatus(steps []chat.PlanStep) string {
	if len(steps) == 0 {
		return "pending"
	}
	settled := 0
	active := false
	for _, s := range steps {
		switch normalizePlanStatus(s.Status) {
		case "done", "skipped", "failed":
			settled++
		case "in_progress":
			active = true
		}
	}
	if settled == len(steps) {
		return "done"
	}
	if active {
		return "running"
	}
	return "pending"
}

func planStepsFromEntries(arr []any) []chat.PlanStep {
	out := make([]chat.PlanStep, 0, len(arr))
	for i, entry := range arr {
		step := asRecord(entry)
		content := firstString(step, []string{"title", "content", "step", "text", "label", "subject"})
		content = strings.TrimSpace(content)
		if content == "" {
			continue
		}
		id := strings.TrimSpace(asString(step["id"]))
		if id == "" {
			id = "step-" + itoa(i+1)
		}
		status := normalizePlanStatus(firstString(step, []string{"status", "state"}))
		out = append(out, chat.PlanStep{ID: id, Content: content, Status: status})
	}
	return out
}

func compactToolName(raw jsonValue) string {
	name := strings.ToLower(asString(raw["title"]))
	if name == "" {
		name = strings.ToLower(asString(raw["name"]))
	}
	var b strings.Builder
	for _, r := range name {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func checklistStepsOf(raw, input jsonValue) []chat.PlanStep {
	compact := compactToolName(raw)
	isChecklist := strings.Contains(compact, "updatesteps") ||
		strings.Contains(compact, "todowrite") ||
		strings.Contains(compact, "writetodos") ||
		strings.Contains(compact, "updatetodos") ||
		strings.Contains(compact, "updateplan")
	if !isChecklist {
		return nil
	}
	for _, key := range []string{"steps", "todos", "plan", "items"} {
		if arr, ok := input[key].([]any); ok && len(arr) > 0 {
			return planStepsFromEntries(arr)
		}
	}
	return nil
}

func (t *timeline) applyIncrementalTask(raw, input jsonValue) ([]chat.PlanStep, bool) {
	compact := compactToolName(raw)
	if strings.Contains(compact, "taskcreate") {
		title := strings.TrimSpace(firstString(input, []string{"subject", "title", "content", "description"}))
		if title == "" {
			return nil, false
		}
		id := strings.TrimSpace(firstString(input, []string{"taskId", "id"}))
		if id == "" {
			id = itoa(len(t.tasks) + 1)
		}
		status := normalizePlanStatus(firstString(input, []string{"status", "state"}))
		updated := false
		for i := range t.tasks {
			if t.tasks[i].ID == id {
				t.tasks[i].Content = title
				t.tasks[i].Status = status
				updated = true
				break
			}
		}
		if !updated {
			t.tasks = append(t.tasks, chat.PlanStep{ID: id, Content: title, Status: status})
		}
		return t.tasks, true
	}
	if strings.Contains(compact, "taskupdate") {
		id := strings.TrimSpace(firstString(input, []string{"taskId", "id"}))
		if id == "" || len(t.tasks) == 0 {
			return nil, false
		}
		rawStatus := strings.ToLower(strings.TrimSpace(firstString(input, []string{"status", "state"})))
		title := strings.TrimSpace(firstString(input, []string{"subject", "title", "content"}))
		for i := range t.tasks {
			if t.tasks[i].ID == id || itoa(i+1) == id {
				if rawStatus == "deleted" {
					t.tasks = append(t.tasks[:i], t.tasks[i+1:]...)
					return t.tasks, len(t.tasks) > 0
				}
				if rawStatus != "" {
					t.tasks[i].Status = normalizePlanStatus(rawStatus)
				}
				if title != "" {
					t.tasks[i].Content = title
				}
				return t.tasks, true
			}
		}
	}
	return nil, false
}

type mcpRef struct {
	name  string
	input any
}

func mcpToolOf(raw, input jsonValue) *mcpRef {
	server := asString(input["ServerName"])
	if server == "" {
		server = asString(input["serverName"])
	}
	tool := asString(input["ToolName"])
	if tool == "" {
		tool = asString(input["toolName"])
	}
	if server != "" && tool != "" {
		args := input["Arguments"]
		if args == nil {
			args = input["arguments"]
		}
		return &mcpRef{name: "mcp__" + server + "__" + tool, input: args}
	}
	title := asString(raw["title"])
	if strings.HasPrefix(title, "Run mcp_") {
		rest := strings.TrimPrefix(title, "Run mcp_")
		if i := strings.IndexByte(rest, '_'); i > 0 {
			return &mcpRef{name: "mcp__" + rest[:i] + "__" + rest[i+1:], input: raw["rawInput"]}
		}
	}
	return nil
}

func outputOf(raw jsonValue, content []jsonValue) string {
	parts := []string{}
	for _, entry := range content {
		if asString(entry["type"]) != "content" {
			continue
		}
		block := asRecord(entry["content"])
		if asString(block["type"]) == "text" {
			if s := asString(block["text"]); s != "" {
				parts = append(parts, s)
			}
		}
	}
	if len(parts) > 0 {
		return strings.Join(parts, "\n")
	}
	if s, ok := raw["rawOutput"].(string); ok {
		return s
	}
	return firstString(asRecord(raw["rawOutput"]), []string{
		"combinedOutput", "combined_output", "output", "stdout", "content", "error",
	})
}

func firstString(record jsonValue, keys []string) string {
	for _, key := range keys {
		if s := asString(record[key]); s != "" {
			return s
		}
	}
	return ""
}

func mapRecords(arr []any) []jsonValue {
	out := make([]jsonValue, 0, len(arr))
	for _, v := range arr {
		out = append(out, asRecord(v))
	}
	return out
}

func tail(text string) string {
	if len(text) <= resultKept {
		return text
	}
	return "…" + text[len(text)-resultKept:]
}

func asBool(v any) bool {
	b, _ := v.(bool)
	return b
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b [12]byte
	i := len(b)
	neg := n < 0
	if neg {
		n = -n
	}
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	if neg {
		i--
		b[i] = '-'
	}
	return string(b[i:])
}
