package pi

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"strings"

	"qterm/internal/chat"
)

// LoadChatHistory rebuilds a saved session (resumeID is its JSONL file) so
// the chat shows the conversation before the agent reconnects.
func (provider) LoadChatHistory(_ string, resumeID string) ([]chat.Item, error) {
	if resumeID == "" {
		return nil, nil
	}
	f, err := os.Open(resumeID)
	if err != nil {
		return nil, nil
	}
	defer f.Close()

	var items []chat.Item
	toolAt := map[string]int{}
	seq := 0
	next := func(prefix string) string { seq++; return fmt.Sprintf("pi-hist-%s-%d", prefix, seq) }

	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 32*1024*1024)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		var entry map[string]any
		if json.Unmarshal([]byte(line), &entry) != nil || str(entry["type"]) != "message" {
			continue
		}
		msg := record(entry["message"])
		switch str(msg["role"]) {
		case "user":
			text, _ := msg["content"].(string)
			if text == "" {
				text = blockText(list(msg["content"]))
			}
			if strings.TrimSpace(text) != "" {
				items = append(items, chat.Item{Kind: "user", ID: next("u"), Text: text})
			}
		case "assistant":
			for _, raw := range list(msg["content"]) {
				b := record(raw)
				switch str(b["type"]) {
				case "thinking":
					if t := str(b["thinking"]); t != "" {
						items = append(items, chat.Item{Kind: "thinking", ID: next("t"), Text: t})
					}
				case "text":
					if t := str(b["text"]); t != "" {
						items = append(items, chat.Item{Kind: "assistant", ID: next("a"), Text: t})
					}
				case "toolCall":
					id := str(b["id"])
					if id == "" {
						id = next("tool")
					}
					name := toolName(str(b["name"]))
					args := record(b["arguments"])
					toolAt[id] = len(items)
					items = append(items, chat.Item{Kind: "tool", ID: id, Name: name, Summary: summarize(name, args), Input: args, Status: "done"})
				}
			}
		case "toolResult":
			i, ok := toolAt[str(msg["toolCallId"])]
			if !ok {
				continue
			}
			if out := contentText(msg["content"]); out != "" {
				items[i].Result = tail(out)
			}
			if msg["isError"] == true {
				items[i].Status = "error"
			}
		}
	}
	return items, nil
}

func str(v any) string {
	s, _ := v.(string)
	return s
}

func record(v any) map[string]any {
	if m, ok := v.(map[string]any); ok {
		return m
	}
	return map[string]any{}
}

func list(v any) []any {
	a, _ := v.([]any)
	return a
}

func num(v any) (int, bool) {
	f, ok := v.(float64)
	return int(f), ok
}

func tail(s string) string {
	if len(s) <= resultKept {
		return s
	}
	return "…" + s[len(s)-resultKept:]
}

func blockText(blocks []any) string {
	var parts []string
	for _, raw := range blocks {
		b := record(raw)
		if str(b["type"]) == "text" {
			if t := str(b["text"]); t != "" {
				parts = append(parts, t)
			}
		}
	}
	return strings.Join(parts, "\n")
}

// contentText is a tool result's text, whatever shape it came in.
func contentText(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	blocks := list(v)
	rec := record(v)
	if blocks == nil {
		blocks = list(rec["content"])
	}
	if t := blockText(blocks); t != "" {
		return t
	}
	if t := str(rec["text"]); t != "" {
		return t
	}
	return str(rec["error"])
}

// toolName maps the agent's tool names onto the ones the chat view draws.
func toolName(raw string) string {
	switch strings.ToLower(raw) {
	case "bash", "shell":
		return "Bash"
	case "read", "ls":
		return "Read"
	case "edit":
		return "Edit"
	case "write":
		return "Write"
	case "grep":
		return "Grep"
	case "find":
		return "Glob"
	case "":
		return "Tool"
	default:
		return raw
	}
}

func summarize(name string, args map[string]any) string {
	first := func(keys ...string) string {
		for _, k := range keys {
			if s := str(args[k]); s != "" {
				return s
			}
		}
		return ""
	}
	switch name {
	case "Bash":
		return first("command")
	case "Read", "Edit", "Write":
		return first("path", "file_path")
	case "Grep", "Glob":
		return first("pattern", "query", "path")
	default:
		return first("path", "command")
	}
}
