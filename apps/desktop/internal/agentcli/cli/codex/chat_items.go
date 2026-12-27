package codex

import (
	"fmt"
	"regexp"
	"strings"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/chatimage"
)

const resultKept = 20_000

func tail(text string) string {
	if len(text) <= resultKept {
		return text
	}
	return "…" + text[len(text)-resultKept:]
}

// toolStatus maps an item's status onto the timeline's.
func toolStatus(status any) string {
	switch asString(status) {
	case "inProgress":
		return "running"
	case "completed":
		return "done"
	default:
		return "error"
	}
}

func durationOf(item map[string]any) int64 {
	if n, ok := asNumber(item["durationMs"]); ok && n > 0 {
		return int64(n)
	}
	return 0
}

// userText is what the user sent, from the pieces it went in as, with a
// preview of each image that can have one.
func userText(content any) (string, int, []chatimage.Preview) {
	images := 0
	var previews []chatimage.Preview
	parts := []string{}
	for _, part := range asArray(content) {
		piece := asRecord(part)
		switch asString(piece["type"]) {
		case "text":
			if s := asString(piece["text"]); s != "" {
				parts = append(parts, s)
			}
		case "image":
			images++
			if mediaType, data, ok := chatimage.SplitDataURL(asString(piece["url"])); ok {
				if p, ok := chatimage.Of(mediaType, data); ok {
					previews = append(previews, p)
				}
			}
		case "localImage":
			images++
			if p, ok := chatimage.OfFile(asString(piece["path"])); ok {
				previews = append(previews, p)
			}
		}
	}
	return strings.Join(parts, "\n"), images, previews
}

// toItem maps one of the server's items onto a timeline item; false for the
// kinds with nothing to show. Tools take the names the timeline already has
// verbs and icons for.
func toItem(raw any, includeUser bool) (chat.Item, bool) {
	item := asRecord(raw)
	id := asString(item["id"])
	if id == "" {
		return chat.Item{}, false
	}
	switch asString(item["type"]) {
	case "userMessage":
		if !includeUser {
			return chat.Item{}, false
		}
		text, images, previews := userText(item["content"])
		if text == "" && images == 0 {
			return chat.Item{}, false
		}
		user := chat.Item{Kind: "user", ID: id, Text: text, ImageCount: images}
		for _, p := range previews {
			user.Thumbnails = append(user.Thumbnails, p.Thumb)
			user.Images = append(user.Images, p.Full)
		}
		return user, true
	case "agentMessage", "plan":
		text := asString(item["text"])
		if text == "" {
			return chat.Item{}, false
		}
		return chat.Item{Kind: "assistant", ID: id, Text: text}, true
	case "reasoning":
		parts := []string{}
		for _, s := range asArray(item["summary"]) {
			if t := asString(s); t != "" {
				parts = append(parts, t)
			}
		}
		if len(parts) == 0 {
			return chat.Item{}, false
		}
		return chat.Item{Kind: "thinking", ID: id, Text: strings.Join(parts, "\n\n")}, true
	case "commandExecution":
		command := asString(item["command"])
		out := chat.Item{
			Kind: "tool", ID: id, Name: "Bash", Summary: command,
			Input:      map[string]any{"command": command},
			Status:     toolStatus(item["status"]),
			DurationMs: durationOf(item),
		}
		if output := asString(item["aggregatedOutput"]); output != "" {
			out.Result = tail(output)
		}
		return out, true
	case "fileChange":
		return fileChangeItem(id, item["changes"], toolStatus(item["status"])), true
	case "mcpToolCall":
		errText := asString(asRecord(item["error"])["message"])
		texts := []string{}
		content := asArray(asRecord(item["result"])["content"])
		for _, part := range content {
			if s := asString(asRecord(part)["text"]); s != "" {
				texts = append(texts, s)
			}
		}
		status := toolStatus(item["status"])
		result := strings.Join(texts, "\n")
		if errText != "" {
			status, result = "error", errText
		}
		return chat.Item{
			Kind: "tool", ID: id,
			Name:       "mcp__" + asString(item["server"]) + "__" + asString(item["tool"]),
			Input:      item["arguments"],
			Status:     status,
			Result:     tail(result),
			Images:     chatimage.FromContent(content),
			DurationMs: durationOf(item),
		}, true
	case "dynamicToolCall":
		name := asString(item["tool"])
		if name == "" {
			name = "Tool"
		}
		status := toolStatus(item["status"])
		if b, ok := item["success"].(bool); ok && !b {
			status = "error"
		}
		return chat.Item{Kind: "tool", ID: id, Name: name, Input: item["arguments"], Status: status, DurationMs: durationOf(item), Images: chatimage.FromContent(asArray(item["contentItems"]))}, true
	// The agent looking at an image file.
	case "imageView":
		path := asString(item["path"])
		view := chat.Item{Kind: "tool", ID: id, Name: "Read", Summary: path, Input: map[string]any{"file_path": path}, Status: "done"}
		if path != "" {
			view.Images = []string{path}
		}
		return view, true
	// An image it made is part of its answer, not one of its steps.
	case "imageGeneration":
		path := asString(item["savedPath"])
		if path == "" {
			path = chatimage.Keep("image/png", asString(item["result"]))
		}
		if path == "" {
			return chat.Item{}, false
		}
		return chat.Item{Kind: "assistant", ID: id, Text: "![Generated image](<" + path + ">)"}, true
	case "collabAgentToolCall":
		prompt := asString(item["prompt"])
		return chat.Item{
			Kind: "tool", ID: id, Name: "Agent",
			Summary: strings.SplitN(prompt, "\n", 2)[0],
			Input:   map[string]any{"prompt": prompt},
			Status:  toolStatus(item["status"]),
		}, true
	case "webSearch":
		query := asString(item["query"])
		// Announced when it starts and when it ends, with no status of its own.
		return chat.Item{
			Kind: "tool", ID: id, Name: "WebSearch", Summary: query,
			Input: map[string]any{"query": query}, Status: "done",
		}, true
	case "contextCompaction":
		return chat.Item{
			Kind: "notice", ID: id, Tone: "info",
			Text: "Earlier conversation summarised", Summarised: true,
		}, true
	default:
		return chat.Item{}, false
	}
}

// fileChangeItem is an edit with every changed file's unified diff.
func fileChangeItem(id string, changes any, status string) chat.Item {
	paths := []string{}
	diffs := []string{}
	for _, c := range asArray(changes) {
		change := asRecord(c)
		path := asString(change["path"])
		paths = append(paths, path)
		if d := unifiedDiff(path, change); d != "" {
			diffs = append(diffs, d)
		}
	}
	first := ""
	if len(paths) > 0 {
		first = paths[0]
	}
	return chat.Item{
		Kind: "tool", ID: id, Name: "Edit",
		Summary: strings.Join(paths, ", "),
		Input:   map[string]any{"file_path": first, "files": paths},
		Status:  status,
		Diff:    strings.Join(diffs, "\n"),
	}
}

// unifiedDiff gives one change file headers. The server sends an update as
// bare hunks, and an added or deleted file as its whole content.
func unifiedDiff(path string, change map[string]any) string {
	body := asString(change["diff"])
	kind := asRecord(change["kind"])
	switch asString(kind["type"]) {
	case "add":
		return "--- /dev/null\n+++ " + path + "\n" + wholeFileHunk(body, '+')
	case "delete":
		return "--- " + path + "\n+++ /dev/null\n" + wholeFileHunk(body, '-')
	}
	if body == "" {
		return ""
	}
	if strings.HasPrefix(body, "--- ") || strings.HasPrefix(body, "diff --git") {
		return strings.TrimRight(body, "\n")
	}
	to := asString(kind["move_path"])
	if to == "" {
		to = path
	}
	return "--- " + path + "\n+++ " + to + "\n" + strings.TrimRight(body, "\n")
}

func wholeFileHunk(content string, sign byte) string {
	content = strings.TrimSuffix(content, "\n")
	if content == "" {
		return ""
	}
	lines := strings.Split(content, "\n")
	var b strings.Builder
	if sign == '+' {
		fmt.Fprintf(&b, "@@ -0,0 +1,%d @@", len(lines))
	} else {
		fmt.Fprintf(&b, "@@ -1,%d +0,0 @@", len(lines))
	}
	for _, l := range lines {
		b.WriteByte('\n')
		b.WriteByte(sign)
		b.WriteString(l)
	}
	return b.String()
}

// planItem is the agent's task list for one turn.
func planItem(turnID string, params map[string]any) (chat.Item, bool) {
	steps := []chat.PlanStep{}
	for i, s := range asArray(params["plan"]) {
		entry := asRecord(s)
		content := strings.TrimSpace(asString(entry["step"]))
		if content == "" {
			continue
		}
		status := asString(entry["status"])
		switch status {
		case "inProgress":
			status = "in_progress"
		case "completed", "pending":
		default:
			status = "pending"
		}
		steps = append(steps, chat.PlanStep{ID: fmt.Sprintf("step-%d", i+1), Content: content, Status: status})
	}
	if len(steps) == 0 {
		return chat.Item{}, false
	}
	return chat.Item{
		Kind: "plan", ID: "codex-plan:" + turnID, Name: "Tasks",
		Text:   strings.TrimSpace(asString(params["explanation"])),
		Status: planStatus(steps),
		Steps:  steps,
	}, true
}

func planStatus(steps []chat.PlanStep) string {
	done, active := 0, false
	for _, s := range steps {
		switch s.Status {
		case "completed":
			done++
		case "in_progress":
			active = true
		}
	}
	switch {
	case done == len(steps):
		return "done"
	case active || done > 0:
		return "running"
	default:
		return "pending"
	}
}

// standardTier is the one that is no faster, said outright: a turn's tier holds
// for the ones after it, so leaving it out wouldn't turn a faster one off.
const standardTier = "default"

// speedsOf is a model's faster tiers: named, or in older versions only ids.
func speedsOf(model map[string]any) []chat.ModelSpeed {
	var out []chat.ModelSpeed
	add := func(id, label string) {
		if id == "" || id == standardTier {
			return
		}
		if label == "" {
			label = strings.ToUpper(id[:1]) + id[1:]
		}
		out = append(out, chat.ModelSpeed{ID: id, Label: label})
	}
	if tiers := asArray(model["serviceTiers"]); len(tiers) > 0 {
		for _, tier := range tiers {
			add(asString(asRecord(tier)["id"]), asString(asRecord(tier)["name"]))
		}
		return out
	}
	for _, id := range asArray(model["additionalSpeedTiers"]) {
		add(asString(id), "")
	}
	return out
}

func toModel(raw any) (core.ChatModel, bool) {
	model := asRecord(raw)
	id := asString(model["id"])
	if id == "" || model["hidden"] == true {
		return core.ChatModel{}, false
	}
	label := asString(model["displayName"])
	if label == "" {
		label = id
	}
	efforts := []string{}
	for _, o := range asArray(model["supportedReasoningEfforts"]) {
		if e := asString(asRecord(o)["reasoningEffort"]); e != "" {
			efforts = append(efforts, e)
		}
	}
	return core.ChatModel{
		ID: id, Label: label, Description: asString(model["description"]), Efforts: efforts,
		DefaultEffort: asString(model["defaultReasoningEffort"]), Speeds: speedsOf(model),
	}, true
}

// ── Errors ──────────────────────────────────────────────────────────────────

// signInNeeded matches the ways this CLI says its login is missing or no
// longer good.
var signInNeeded = regexp.MustCompile(`(?i)sign in again|log ?in again|refresh token|not (logged|signed) in|log ?in required|unauthorized|\b401\b|relogin`)

var (
	fixSignIn = chat.Fix{Kind: "sign-in", Label: "Sign in", Command: signInCommand}
	fixRetry  = chat.Fix{Kind: "retry", Label: "Try again"}
)

// errorInfoKind reads codexErrorInfo, which is a bare string or an object
// keyed by the kind.
func errorInfoKind(info any) string {
	if s := asString(info); s != "" {
		return s
	}
	for k := range asRecord(info) {
		return k
	}
	return ""
}

// errorNotice turns a turn error into a notice, with what fixes it.
func errorNotice(id string, turnErr map[string]any, limits map[string]any) chat.Item {
	text := strings.TrimSpace(asString(turnErr["message"]))
	if detail := strings.TrimSpace(asString(turnErr["additionalDetails"])); detail != "" {
		if text == "" {
			text = detail
		} else {
			text += "\n" + detail
		}
	}
	if text == "" {
		text = "The agent hit an error."
	}
	item := chat.Item{Kind: "notice", ID: id, Tone: "error", Status: "error", Text: text}
	kind := errorInfoKind(turnErr["codexErrorInfo"])
	switch {
	case kind == "unauthorized" || signInNeeded.MatchString(text):
		item.Fixes = []chat.Fix{fixSignIn}
	case kind == "usageLimitExceeded" || kind == "sessionBudgetExceeded":
		if at := limitResetsAt(limits); at > 0 {
			if !strings.Contains(strings.ToLower(text), "try again") {
				item.Text += "\nResets " + resetTime(at) + "."
			}
			// The app can carry the turn on by itself once it resets.
			item.Limit = &chat.UsageLimit{ResetsAt: at * 1000}
		}
		item.Fixes = []chat.Fix{fixRetry}
	case kind == "contextWindowExceeded", kind == "cyberPolicy", kind == "misalignmentPolicyViolation", kind == "badRequest":
		// Trying the same thing again fails the same way.
	default:
		item.Fixes = []chat.Fix{fixRetry}
	}
	return item
}

// limitResetsAt is when the exhausted rate-limit window opens again (epoch
// seconds), from the last snapshot the server sent; 0 when it didn't say.
func limitResetsAt(limits map[string]any) int64 {
	var latest float64
	for _, key := range []string{"primary", "secondary"} {
		w := asRecord(limits[key])
		used, _ := asNumber(w["usedPercent"])
		at, ok := asNumber(w["resetsAt"])
		if ok && used >= 100 && at > latest {
			latest = at
		}
	}
	return int64(latest)
}

func resetTime(at int64) string {
	t := time.Unix(at, 0).Local()
	now := time.Now()
	if t.YearDay() == now.YearDay() && t.Year() == now.Year() {
		return "at " + t.Format("3:04 PM")
	}
	return t.Format("Jan 2, 3:04 PM")
}

// startFailure explains why a conversation couldn't open, and says so in the
// chat with a fix when signing in is it.
func startFailure(err error) (string, []chat.Fix) {
	msg := strings.TrimSpace(err.Error())
	msg = strings.TrimPrefix(msg, "failed to load configuration: ")
	if signInNeeded.MatchString(msg) {
		return msg, []chat.Fix{fixSignIn}
	}
	return msg, []chat.Fix{fixRetry}
}
