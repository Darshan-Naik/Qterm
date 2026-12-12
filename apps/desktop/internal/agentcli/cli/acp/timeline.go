package acp

import (
	"encoding/json"
	"regexp"
	"strings"

	"qterm/internal/chat"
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

type timeline struct {
	emit        func(chat.Item)
	includeUser bool
	idPrefix    string
	seq         int
	turn        int
	open        *segment
	tools       map[string]jsonValue
	tasks       []chat.PlanStep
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

func (t *timeline) closeSegment() { t.open = nil }

func (t *timeline) emitSegment() {
	if t.open == nil {
		return
	}
	switch t.open.kind {
	case "user":
		text := strings.TrimSpace(instructionsRE.ReplaceAllString(t.open.text, ""))
		if text != "" {
			t.emit(chat.Item{Kind: "user", ID: t.open.id, Text: text})
		}
	case "assistant", "thinking":
		if t.open.text != "" {
			t.emit(chat.Item{Kind: t.open.kind, ID: t.open.id, Text: t.open.text})
		}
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
		t.open = &segment{kind: kind, id: t.nextID(kind)}
	}
	t.open.text += text
	t.emitSegment()
}

func (t *timeline) mergeTool(raw jsonValue) jsonValue {
	id := asString(raw["toolCallId"])
	known := t.tools[id]
	if known == nil {
		known = jsonValue{}
	}
	merged := jsonValue{}
	for k, v := range known {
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

// apply handles one session/update. Returns false for kinds the caller must handle.
func (t *timeline) apply(update jsonValue) bool {
	if !t.includeUser {
		if meta := asRecord(update["_meta"]); asBool(meta["isReplay"]) {
			return true
		}
	}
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
		merged := t.mergeTool(update)
		if planItem, ok := t.planFromTool(merged); ok {
			t.emit(planItem)
			return true
		}
		t.emit(toToolItem(merged))
		return true
	case "plan":
		t.closeSegment()
		steps := planStepsFromEntries(asArray(update["entries"]))
		if len(steps) == 0 {
			return true
		}
		t.tasks = steps
		t.emit(t.makePlanItem(steps))
		return true
	default:
		return false
	}
}

func (t *timeline) commandRunning() bool {
	for _, tool := range t.tools {
		if asString(tool["kind"]) == "execute" {
			st := asString(tool["status"])
			if st != "completed" && st != "failed" {
				return true
			}
		}
	}
	return false
}

func (t *timeline) endTurn() {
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

func toToolItem(raw jsonValue) chat.Item {
	id := asString(raw["toolCallId"])
	kind := asString(raw["kind"])
	title := asString(raw["title"])
	input := asRecord(raw["rawInput"])
	content := mapRecords(asArray(raw["content"]))
	locations := []string{}
	for _, loc := range asArray(raw["locations"]) {
		if p := asString(asRecord(loc)["path"]); p != "" {
			locations = append(locations, p)
		}
	}
	status := "running"
	switch {
	case asString(raw["status"]) == "failed" || (asString(raw["status"]) == "completed" && failedExit(raw)):
		status = "error"
	case asString(raw["status"]) == "completed":
		status = "done"
	}
	output := outputOf(raw, content)
	result := ""
	if output != "" {
		result = tail(output)
	}
	pathOf := func() string {
		if len(locations) > 0 {
			return locations[0]
		}
		return firstString(input, pathKeys)
	}

	if mcp := mcpToolOf(raw, input); mcp != nil {
		item := chat.Item{Kind: "tool", ID: id, Name: mcp.name, Status: status, Result: result}
		return item
	}
	if subagentRE.MatchString(title) {
		prompt := firstString(input, []string{"Prompt", "prompt", "Task", "task", "Message", "message"})
		summary := title
		if prompt != "" {
			summary = strings.SplitN(prompt, "\n", 2)[0]
		}
		return chat.Item{Kind: "tool", ID: id, Name: "Agent", Summary: summary, Status: status, Result: result}
	}

	switch kind {
	case "execute":
		command := firstString(input, commandKeys)
		if command == "" {
			command = title
		}
		return chat.Item{Kind: "tool", ID: id, Name: "Bash", Summary: command, Status: status, Result: result}
	case "edit":
		filePath := pathOf()
		summary := filePath
		if summary == "" {
			summary = title
		}
		name := "Edit"
		return chat.Item{Kind: "tool", ID: id, Name: name, Summary: summary, Status: status}
	case "read":
		filePath := pathOf()
		summary := filePath
		if summary == "" {
			summary = title
		}
		return chat.Item{Kind: "tool", ID: id, Name: "Read", Summary: summary, Status: status, Result: result}
	case "search":
		pattern := firstString(input, []string{"pattern", "Pattern", "query", "Query", "SearchPattern"})
		if pattern == "" {
			pattern = title
		}
		summary := title
		if summary == "" {
			summary = pattern
		}
		return chat.Item{Kind: "tool", ID: id, Name: "Grep", Summary: summary, Status: status, Result: result}
	case "fetch":
		url := firstString(input, []string{"url", "Url", "URL", "query"})
		if url == "" {
			url = title
		}
		return chat.Item{Kind: "tool", ID: id, Name: "WebFetch", Summary: url, Status: status, Result: result}
	default:
		name := title
		if name == "" {
			name = "Tool"
		}
		return chat.Item{Kind: "tool", ID: id, Name: name, Status: status, Result: result}
	}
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

type mcpRef struct{ name string }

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
		return &mcpRef{name: "mcp__" + server + "__" + tool}
	}
	title := asString(raw["title"])
	if strings.HasPrefix(title, "Run mcp_") {
		rest := strings.TrimPrefix(title, "Run mcp_")
		if i := strings.IndexByte(rest, '_'); i > 0 {
			return &mcpRef{name: "mcp__" + rest[:i] + "__" + rest[i+1:]}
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

func encodeLoose(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		return ""
	}
	return string(b)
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
