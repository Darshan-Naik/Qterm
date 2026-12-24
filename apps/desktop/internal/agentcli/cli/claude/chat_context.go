package claude

import (
	"os"
	"sort"
	"strings"

	"qterm/internal/chat"
)

// ReadContext asks what is taking up the conversation's space, part by
// part. Counting takes the agent a moment, so it is asked for only when the
// breakdown is opened.
func (c *connection) ReadContext() (*chat.ContextBreakdown, error) {
	seq := c.gauge.next()
	usage, err := c.request("get_context_usage", map[string]any{"detail": "full"}, controlTimeout)
	if err != nil {
		return nil, err
	}
	out := contextBreakdown(usage)
	if out != nil && isTrue(usage["isAutoCompactEnabled"]) {
		out.AutoCompact = c.autoCompact(usage)
	}
	// Opening the breakdown also brings the ring up to date.
	if out != nil {
		c.applyContext(out.Used, out.Max, seq)
	}
	return out, nil
}

// autoCompact is when the agent summarises. Left to itself it only settles
// on a size in its first turn; until then it reports the model's full one.
func (c *connection) autoCompact(usage jsonObj) *chat.AutoCompact {
	c.mu.Lock()
	settled := c.turn > 0
	c.mu.Unlock()
	out := &chat.AutoCompact{Window: c.opts.AutoCompactWindow}
	if out.Window == 0 && settled {
		out.Auto = intOf(usage["maxTokens"])
	}
	if out.Window > 0 || settled {
		out.At = intOf(usage["autoCompactThreshold"])
	}
	return out
}

// contextBreakdown reads the agent's context usage report. Nil when it gave
// no limit to measure against.
func contextBreakdown(usage jsonObj) *chat.ContextBreakdown {
	max := intOf(usage["maxTokens"])
	if max <= 0 {
		return nil
	}
	out := &chat.ContextBreakdown{
		Used:  intOf(usage["totalTokens"]),
		Max:   max,
		Model: str(usage["model"]),
		Rows:  []chat.ContextRow{},
	}
	for _, raw := range arr(usage["categories"]) {
		row := rec(raw)
		tokens := intOf(row["tokens"])
		name := str(row["name"])
		if tokens <= 0 || name == "" {
			continue
		}
		out.Rows = append(out.Rows, chat.ContextRow{Label: name, Tokens: tokens, Kind: contextKind(row)})
	}

	home, _ := os.UserHomeDir()
	group := func(label string, list []any, name func(jsonObj) string, keep func(jsonObj) bool) {
		items := make([]chat.ContextEntry, 0, len(list))
		for _, raw := range list {
			entry := rec(raw)
			if keep != nil && !keep(entry) {
				continue
			}
			if n := name(entry); n != "" {
				items = append(items, chat.ContextEntry{Name: n, Tokens: intOf(entry["tokens"])})
			}
		}
		if len(items) == 0 {
			return
		}
		sort.SliceStable(items, func(i, j int) bool { return items[i].Tokens > items[j].Tokens })
		out.Details = append(out.Details, chat.ContextGroup{Label: label, Items: items})
	}
	group("MCP tools", arr(usage["mcpTools"]), func(t jsonObj) string {
		// Wire names are "mcp__server__tool"; the server is said separately.
		tool := str(t["name"])
		if parts := strings.SplitN(tool, "__", 3); len(parts) == 3 {
			tool = parts[2]
		}
		if server := str(t["serverName"]); server != "" {
			return server + " · " + tool
		}
		return tool
	}, func(t jsonObj) bool { return t["isLoaded"] != false })
	group("Memory files", arr(usage["memoryFiles"]), func(f jsonObj) string {
		path := str(f["path"])
		if home != "" && strings.HasPrefix(path, home) {
			path = "~" + strings.TrimPrefix(path, home)
		}
		return path
	}, nil)
	group("Custom agents", arr(usage["agents"]), func(a jsonObj) string { return str(a["agentType"]) }, nil)
	group("Skills", arr(rec(usage["skills"])["skillFrontmatter"]), func(s jsonObj) string { return str(s["name"]) }, nil)
	return out
}

// contextKind sorts a category into what it is: space in use, room the
// agent holds back for summarising, free space, or things it can load but
// hasn't.
func contextKind(row jsonObj) string {
	switch kind := str(row["kind"]); kind {
	case "buffer", "reserved":
		return "reserved"
	case "free", "deferred":
		return kind
	}
	if isTrue(row["isDeferred"]) {
		return "deferred"
	}
	name := strings.ToLower(str(row["name"]))
	switch {
	case strings.Contains(name, "free"):
		return "free"
	case strings.Contains(name, "buffer"):
		return "reserved"
	}
	return "used"
}
