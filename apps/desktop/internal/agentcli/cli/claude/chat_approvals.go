package claude

import (
	"encoding/json"
	"sort"
	"strings"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// Requests the agent makes of us: permission to use a tool (which is also
// how it asks a question or puts a plan up for approval) and an MCP server
// asking the user for something. Each waits on the user in its own
// goroutine; the reader goes on.

const (
	// The agent asking the user something; the answer goes back as extra
	// input to the tool.
	questionTool = "AskUserQuestion"
	// The agent asking to leave plan mode and start on the plan it wrote.
	planTool = "ExitPlanMode"
)

// The agent's own tools that only look something up.
var readOnlyTools = map[string]bool{
	"Read": true, "Glob": true, "Grep": true, "LS": true, "NotebookRead": true,
	"WebSearch": true, "WebFetch": true,
}

func (c *connection) answerRequest(id string, req jsonObj) {
	switch str(req["subtype"]) {
	case "can_use_tool":
		g := c.openGate(id)
		go c.answerPermission(id, req, g)
	case "elicitation":
		g := c.openGate(id)
		go c.answerElicitation(id, req, g)
	case "hook_callback":
		g := c.openGate(id)
		go c.answerHookCallback(id, req, g)
	default:
		_ = c.send(map[string]any{
			"type": "control_response",
			"response": map[string]any{
				"subtype": "error", "request_id": id, "error": "Not supported here: " + str(req["subtype"]),
			},
		})
	}
}

func (c *connection) openGate(id string) *gate {
	g := &gate{ch: make(chan struct{})}
	c.gateMu.Lock()
	c.gates[id] = g
	c.gateMu.Unlock()
	return g
}

func (c *connection) closeGate(id string) {
	c.gateMu.Lock()
	delete(c.gates, id)
	c.gateMu.Unlock()
}

func (c *connection) reply(id string, response any) {
	_ = c.send(map[string]any{
		"type":     "control_response",
		"response": map[string]any{"subtype": "success", "request_id": id, "response": response},
	})
}

// ask puts an approval to the user. ok is false when it was withdrawn; then
// whether the user stopped the turn says how to answer the agent.
func (c *connection) ask(id string, approval core.ChatApproval, g *gate) (resp core.ChatApprovalResponse, ok bool) {
	defer c.closeGate(id)
	resp, err := c.host.RequestApproval(approval, g.ch)
	if err != nil {
		return resp, false
	}
	select {
	case <-g.ch:
		return resp, false
	default:
		return resp, true
	}
}

func parseQuestions(input jsonObj) []core.ChatQuestion {
	out := []core.ChatQuestion{}
	for _, raw := range arr(input["questions"]) {
		q := rec(raw)
		question := core.ChatQuestion{
			Question:    str(q["question"]),
			Header:      str(q["header"]),
			MultiSelect: isTrue(q["multiSelect"]),
		}
		if question.Question == "" {
			continue
		}
		for _, o := range arr(q["options"]) {
			opt := rec(o)
			if label := str(opt["label"]); label != "" {
				question.Options = append(question.Options, core.ChatQuestionOption{
					Label: label, Description: str(opt["description"]),
				})
			}
		}
		out = append(out, question)
	}
	return out
}

// readsOnly says whether a call can only look something up: one of the
// agent's read tools, or an MCP tool its server marks as changing nothing.
func (c *connection) readsOnly(tool string) bool {
	if readOnlyTools[tool] {
		return true
	}
	if !strings.HasPrefix(tool, "mcp__") {
		return false
	}
	// Asked each time, since servers connect behind the chat and a name it
	// can't place is not a read.
	resp, err := c.request("mcp_status", nil, 5*time.Second)
	if err != nil {
		return false
	}
	for _, raw := range arr(resp["mcpServers"]) {
		server := rec(raw)
		prefix := "mcp__" + mcpWireName(str(server["name"])) + "__"
		for _, t := range arr(server["tools"]) {
			tool2 := rec(t)
			notes := rec(tool2["annotations"])
			name := str(tool2["name"])
			if (name == tool || prefix+name == tool) && isTrue(notes["readOnly"]) && !isTrue(notes["destructive"]) {
				return true
			}
		}
	}
	return false
}

// mcpWireName is a server's name as it appears inside a tool's name, where
// anything but letters, digits, "_" and "-" has become "_".
func mcpWireName(server string) string {
	var b strings.Builder
	for _, r := range server {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			b.WriteRune(r)
		} else {
			b.WriteByte('_')
		}
	}
	return b.String()
}

func (c *connection) answerPermission(id string, req jsonObj, g *gate) {
	tool := str(req["tool_name"])
	input := rec(req["input"])
	toolUseID := str(req["tool_use_id"])
	if core.NeverAsks(tool) {
		c.closeGate(id)
		c.reply(id, map[string]any{"toolUseID": toolUseID, "behavior": "allow", "updatedInput": input})
		return
	}
	summary := toolSummary(tool, input)

	title := tool
	switch {
	case tool == planTool:
		title = "Start on this plan"
	case tool == questionTool:
		title = "The agent has a question"
	case summary != "":
		title = tool + ": " + summary
	}
	// Why it is asking, and the path that tripped the check when the request
	// is about reaching outside the allowed folders.
	reasons := []string{}
	if r := str(req["decision_reason"]); r != "" {
		reasons = append(reasons, r)
	}
	if p := str(req["blocked_path"]); p != "" {
		reasons = append(reasons, "Path: "+p)
	}
	approvalID := toolUseID
	if approvalID == "" {
		approvalID = id
	}
	approval := core.ChatApproval{
		ID:             approvalID,
		ToolName:       tool,
		Title:          title,
		Reason:         strings.Join(reasons, "\n"),
		Input:          input,
		CanAlwaysAllow: !isTrue(req["suppress_always_allow_rule"]) && tool != planTool && tool != questionTool,
		ItemID:         toolUseID,
		// Only a side chat is decided on this, so only it pays for finding out.
		// A tool server vouches for its tool whatever it is given; for the
		// agent's own, every field has to be one that can't do more than look.
		ReadOnly: c.opts.SideChat && c.readsOnly(tool) &&
			(strings.HasPrefix(tool, "mcp__") || chat.LooksOnly(tool, input)),
	}
	if tool == planTool && strings.TrimSpace(str(input["plan"])) != "" {
		file := str(input["planFilePath"])
		if file == "" {
			file = str(input["filePath"])
		}
		approval.Plan = &chat.Plan{Text: str(input["plan"]), FilePath: file}
	}
	if tool == questionTool {
		approval.Questions = parseQuestions(input)
	}

	resp, ok := c.ask(id, approval, g)
	result := map[string]any{"toolUseID": toolUseID}
	if !ok {
		// Withdrawn by the agent, or the agent is gone: it wants no answer.
		if !g.interrupted.Load() || c.exited.Load() {
			return
		}
		result["behavior"] = "deny"
		result["message"] = "The user stopped this turn."
		result["interrupt"] = true
		c.reply(id, result)
		return
	}
	switch resp.Decision {
	case "allow", "submit":
		updated := input
		if tool == planTool {
			// An edited plan replaces the agent's own; it is told the plan
			// was changed and given the new text.
			if resp.Plan != "" {
				updated = copyObj(input)
				updated["plan"] = resp.Plan
			}
			// Approving a plan is also leaving plan mode: the agent goes on
			// to do the work, asking before each change as usual.
			go func() {
				if _, err := c.request("set_permission_mode", map[string]any{"mode": "default"}, controlTimeout); err == nil {
					c.host.SetMeta(core.ChatMeta{PermissionMode: chat.ModeAsk})
				}
			}()
		}
		result["behavior"] = "allow"
		result["updatedInput"] = updated
	case "allow-always":
		result["behavior"] = "allow"
		result["updatedInput"] = input
		result["updatedPermissions"] = sessionPermissions(tool, req["permission_suggestions"])
	case "answer":
		c.mu.Lock()
		c.tools.answered(toolUseID, resp.Answers)
		c.mu.Unlock()
		updated := copyObj(input)
		answers := map[string]any{}
		for q, a := range resp.Answers {
			answers[q] = a
		}
		updated["answers"] = answers
		result["behavior"] = "allow"
		result["updatedInput"] = updated
	default:
		msg := strings.TrimSpace(resp.Message)
		if msg == "" {
			if tool == planTool {
				msg = "The user wants to keep planning. Ask what they would change, and do not start the work yet."
			} else {
				msg = "The user declined this action."
			}
		}
		result["behavior"] = "deny"
		result["message"] = msg
	}
	c.reply(id, result)
}

// sessionPermissions is what "always" grants: the rest of this session,
// never a rule written to the user's settings files. Every suggestion the
// agent made is pinned to the session; with none, the tool itself is.
func sessionPermissions(tool string, suggestions any) []any {
	out := []any{}
	for _, raw := range arr(suggestions) {
		s := copyObj(rec(raw))
		if len(s) == 0 {
			continue
		}
		s["destination"] = "session"
		out = append(out, s)
	}
	if len(out) > 0 {
		return out
	}
	return []any{map[string]any{
		"type":        "addRules",
		"rules":       []any{map[string]any{"toolName": tool}},
		"behavior":    "allow",
		"destination": "session",
	}}
}

func copyObj(m jsonObj) jsonObj {
	out := make(jsonObj, len(m)+1)
	for k, v := range m {
		out[k] = v
	}
	return out
}

// formFields is what a tool server asks for, from the JSON schema it sends:
// one field per top-level property.
func formFields(schema jsonObj) []chat.FormField {
	props := rec(schema["properties"])
	required := map[string]bool{}
	for _, r := range arr(schema["required"]) {
		required[str(r)] = true
	}
	// Properties in the order the server gave, when it says.
	order := []string{}
	for _, k := range arr(schema["propertyOrder"]) {
		if _, ok := props[str(k)]; ok {
			order = append(order, str(k))
		}
	}
	if len(order) != len(props) {
		order = sortedKeys(props)
	}
	out := make([]chat.FormField, 0, len(order))
	for _, key := range order {
		p := rec(props[key])
		label := str(p["title"])
		if label == "" {
			label = key
		}
		field := chat.FormField{ID: key, Label: label, Required: required[key]}
		for _, e := range arr(p["enum"]) {
			field.Options = append(field.Options, str(e))
		}
		if field.Options == nil && str(p["type"]) == "boolean" {
			field.Options = []string{"true", "false"}
		}
		if d, ok := p["default"]; ok && d != nil {
			field.Value = strings.TrimSpace(strings.Trim(jsonText(d), `"`))
		}
		out = append(out, field)
	}
	return out
}

func (c *connection) answerElicitation(id string, req jsonObj, g *gate) {
	server := str(req["mcp_server_name"])
	shown := str(req["display_name"])
	if shown == "" {
		shown = server
	}
	schema := rec(req["requested_schema"])
	form := &chat.Form{}
	if str(req["mode"]) == "url" {
		form.URL = str(req["url"])
	} else {
		form.Fields = formFields(schema)
	}
	approvalID := str(req["elicitation_id"])
	if approvalID == "" {
		approvalID = id
	}
	resp, ok := c.ask(id, core.ChatApproval{
		ID:       approvalID,
		ToolName: server,
		Title:    str(req["message"]),
		Reason:   "Asked by the “" + shown + "” tool server.",
		Input:    schema,
		Form:     form,
	}, g)
	if !ok {
		if g.interrupted.Load() {
			c.reply(id, map[string]any{"action": "cancel"})
		}
		return
	}
	switch resp.Decision {
	case "submit":
		c.reply(id, map[string]any{"action": "accept", "content": resp.Values})
	case "allow":
		c.reply(id, map[string]any{"action": "accept"})
	default:
		c.reply(id, map[string]any{"action": "decline"})
	}
}

func sortedKeys(m jsonObj) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func jsonText(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		return ""
	}
	return string(b)
}

func initPayload(opts core.ChatStartOptions, servers map[string]any) map[string]any {
	init := map[string]any{"promptSuggestions": !opts.SideChat && !opts.Probe}
	if instructions := strings.TrimSpace(opts.Instructions); instructions != "" {
		init["appendSystemPrompt"] = instructions
	}
	if len(servers) > 0 {
		init["mcpServers"] = servers
	}
	if hooks := chatHooks(opts); len(hooks) > 0 {
		init["hooks"] = hooks
	}
	return init
}

// chatHooks registers what the chat has a say in. AskWhenBlocked turns an
// auto-mode classifier block into a user question: PermissionDenied asks, and
// PreToolUse lets the one retry the user allowed through. A StepGate is asked
// on the same PreToolUse.
func chatHooks(opts core.ChatStartOptions) map[string]any {
	hooks := map[string]any{}
	if opts.AskWhenBlocked {
		hooks["PermissionDenied"] = []any{
			map[string]any{
				"hookCallbackIds": []string{hookBlockedDenied},
				"timeout":         blockedAskTimeoutS,
			},
		}
	}
	if opts.AskWhenBlocked || opts.StepGate != nil {
		hooks["PreToolUse"] = []any{
			map[string]any{
				"hookCallbackIds": []string{hookBeforeTool},
			},
		}
	}
	return hooks
}

func callKey(toolName string, input any) string {
	b, err := json.Marshal(input)
	if err != nil {
		return toolName + "\nnull"
	}
	return toolName + "\n" + string(b)
}

func (c *connection) answerHookCallback(id string, req jsonObj, g *gate) {
	callbackID := str(req["callback_id"])
	input := rec(req["input"])
	eventName := str(input["hook_event_name"])

	switch callbackID {
	case hookBlockedDenied:
		if eventName != "PermissionDenied" {
			c.closeGate(id)
			c.reply(id, map[string]any{})
			return
		}
		toolName := str(input["tool_name"])
		rawInput := input["tool_input"]
		inputObj := rec(rawInput)
		summary := toolSummary(toolName, inputObj)
		title := toolName
		if summary != "" {
			title = toolName + ": " + summary
		}
		reason := strings.TrimSpace("The agent’s safety check blocked this. " + str(input["reason"]))
		approvalID := str(input["tool_use_id"])
		if approvalID == "" {
			approvalID = str(req["tool_use_id"])
		}
		if approvalID == "" {
			approvalID = id
		}
		resp, ok := c.ask(id, core.ChatApproval{
			ID:             approvalID,
			ItemID:         approvalID,
			ToolName:       toolName,
			Title:          title,
			Reason:         reason,
			Input:          inputObj,
			CanAlwaysAllow: false,
		}, g)
		if !ok {
			if !g.interrupted.Load() || c.exited.Load() {
				return
			}
			c.reply(id, map[string]any{})
			return
		}
		if resp.Decision != "allow" && resp.Decision != "allow-always" {
			c.reply(id, map[string]any{})
			return
		}
		c.grantedMu.Lock()
		if c.granted == nil {
			c.granted = map[string]struct{}{}
		}
		c.granted[callKey(toolName, rawInput)] = struct{}{}
		c.grantedMu.Unlock()
		c.reply(id, map[string]any{
			"hookSpecificOutput": map[string]any{
				"hookEventName": "PermissionDenied",
				"retry":         true,
			},
		})
	case hookBeforeTool:
		c.closeGate(id)
		if eventName != "PreToolUse" {
			c.reply(id, map[string]any{})
			return
		}
		key := callKey(str(input["tool_name"]), input["tool_input"])
		c.grantedMu.Lock()
		_, allowed := c.granted[key]
		if allowed {
			delete(c.granted, key)
		}
		c.grantedMu.Unlock()
		if allowed {
			c.reply(id, beforeToolAnswer("allow", "The user allowed this call."))
			return
		}
		if why := c.stepRefusal(input); why != "" {
			c.reply(id, beforeToolAnswer("deny", why))
			return
		}
		c.reply(id, map[string]any{})
	default:
		c.closeGate(id)
		c.reply(id, map[string]any{})
	}
}

func beforeToolAnswer(decision, reason string) map[string]any {
	return map[string]any{
		"hookSpecificOutput": map[string]any{
			"hookEventName":            "PreToolUse",
			"permissionDecision":       decision,
			"permissionDecisionReason": reason,
		},
	}
}

// stepRefusal asks the chat's step gate about a call. Only the agent's own
// steps count, not a sub-agent's, and a question to the user is always theirs
// to be asked.
func (c *connection) stepRefusal(input jsonObj) string {
	tool := str(input["tool_name"])
	if c.opts.StepGate == nil || tool == questionTool || str(input["agent_id"]) != "" {
		return ""
	}
	return c.opts.StepGate(tool)
}
