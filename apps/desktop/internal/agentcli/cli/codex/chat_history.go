package codex

import (
	"bufio"
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// LoadChatHistory is the conversation so far, asked of a server started for
// the question and stopped once it has answered, so it maps exactly as the
// live view does. Without a server (or when it can't answer) the rollout file
// on disk is read instead.
func (provider) LoadChatHistory(cwd, resumeID string) ([]chat.Item, error) {
	resumeID = strings.TrimSpace(resumeID)
	if resumeID == "" {
		return nil, nil
	}
	if bin, ok := resolveBin(); ok {
		if items, ok := readThread(bin, cwd, resumeID); ok {
			return items, nil
		}
	}
	return provider{}.ReadChatRecord(cwd, resumeID)
}

// ReadChatRecord reads the rollout file, without a server.
func (provider) ReadChatRecord(_, resumeID string) ([]chat.Item, error) {
	path := findRollout(strings.TrimSpace(resumeID))
	if path == "" {
		return nil, nil
	}
	return rolloutItems(path), nil
}

func readThread(bin, cwd, threadID string) ([]chat.Item, bool) {
	var rpc rpcClient
	rpc = openRPC(bin, cwd, "", core.EnvChange{}, acp.RPCHandlers{
		OnRequest: func(id any, method string, _ map[string]any) {
			rpc.Reject(id, "Not supported here: "+method)
		},
	})
	defer rpc.Close()
	type answer struct {
		read map[string]any
		err  error
	}
	got := make(chan answer, 1)
	go func() {
		if err := handshake(rpc); err != nil {
			got <- answer{err: err}
			return
		}
		read, err := rpc.Request("thread/read", map[string]any{"threadId": threadID, "includeTurns": true})
		got <- answer{read: read, err: err}
	}()
	var res answer
	select {
	case res = <-got:
	case <-time.After(historyTimeoutMS * time.Millisecond):
		return nil, false
	}
	if res.err != nil {
		return nil, false
	}
	return threadItems(asRecord(res.read["thread"])), true
}

// threadItems flattens a thread's turns into timeline items.
func threadItems(thread map[string]any) []chat.Item {
	out := []chat.Item{}
	for _, t := range asArray(thread["turns"]) {
		turn := asRecord(t)
		for _, raw := range asArray(turn["items"]) {
			item, ok := toItem(raw, true)
			if !ok {
				continue
			}
			// A turn that ended without settling its tools left them running.
			if item.Kind == "tool" && item.Status == "running" {
				item.Status = "done"
			}
			out = append(out, item)
		}
		if asString(turn["status"]) == "failed" {
			out = append(out, errorNotice("codex-error:"+asString(turn["id"]), asRecord(turn["error"]), nil))
		}
	}
	return out
}

// findRollout is the rollout file holding a thread, by the id in its name.
func findRollout(id string) string {
	root := filepath.Join(home(), "sessions")
	found := ""
	_ = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil || found != "" {
			return nil
		}
		if d.IsDir() {
			return nil
		}
		base := d.Name()
		if !strings.HasPrefix(base, "rollout-") || !strings.HasSuffix(base, ".jsonl") {
			return nil
		}
		if m := rolloutIDRe.FindStringSubmatch(base); len(m) > 1 && m[1] == id {
			found = path
			return fs.SkipAll
		}
		return nil
	})
	return found
}

// rolloutItems reads a rollout file into the server's item shapes, then maps
// them as the live view does.
func rolloutItems(path string) []chat.Item {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()

	type record struct {
		Type    string          `json:"type"`
		Payload json.RawMessage `json:"payload"`
	}
	raws := []map[string]any{}
	patchEvents := false
	itemMessages := false
	seq := 0
	nextID := func(kind string) string {
		seq++
		return "rollout:" + kind + ":" + strconv.Itoa(seq)
	}
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 256*1024), 32*1024*1024)
	for sc.Scan() {
		var rec record
		if json.Unmarshal(sc.Bytes(), &rec) != nil || rec.Type != "event_msg" {
			continue
		}
		var p map[string]any
		if json.Unmarshal(rec.Payload, &p) != nil {
			continue
		}
		switch asString(p["type"]) {
		case "user_message":
			content := []any{map[string]any{"type": "text", "text": asString(p["message"])}}
			for range asArray(p["images"]) {
				content = append(content, map[string]any{"type": "image"})
			}
			for range asArray(p["local_images"]) {
				content = append(content, map[string]any{"type": "localImage"})
			}
			raws = append(raws, map[string]any{"type": "userMessage", "id": nextID("user"), "content": content, "fromEvent": true})
		case "agent_message":
			raws = append(raws, map[string]any{"type": "agentMessage", "id": nextID("agent"), "text": asString(p["message"]), "fromEvent": true})
		case "web_search_end":
			if q := asString(p["query"]); q != "" {
				raws = append(raws, map[string]any{"type": "webSearch", "id": nextID("search"), "query": q})
			}
		case "context_compacted":
			raws = append(raws, map[string]any{"type": "contextCompaction", "id": nextID("compact")})
		case "patch_apply_end":
			patchEvents = true
			status := "completed"
			if p["success"] == false {
				status = "failed"
			}
			raws = append(raws, map[string]any{
				"type": "fileChange", "id": asString(p["call_id"]), "status": status,
				"changes": rolloutChanges(p["changes"]),
			})
		case "item_completed":
			item := asRecord(p["item"])
			switch asString(item["type"]) {
			case "UserMessage":
				itemMessages = true
				content := []any{}
				for _, part := range asArray(item["content"]) {
					piece := asRecord(part)
					switch strings.ToLower(asString(piece["type"])) {
					case "text":
						content = append(content, map[string]any{"type": "text", "text": asString(piece["text"])})
					case "image", "local_image", "localimage":
						content = append(content, map[string]any{"type": "image"})
					}
				}
				raws = append(raws, map[string]any{"type": "userMessage", "id": asString(item["id"]), "content": content})
			case "AgentMessage":
				itemMessages = true
				texts := []string{}
				for _, part := range asArray(item["content"]) {
					if t := asString(asRecord(part)["text"]); t != "" {
						texts = append(texts, t)
					}
				}
				raws = append(raws, map[string]any{"type": "agentMessage", "id": asString(item["id"]), "text": strings.Join(texts, "\n")})
			case "Reasoning":
				raws = append(raws, map[string]any{"type": "reasoning", "id": asString(item["id"]), "summary": item["summary_text"]})
			case "CommandExecution":
				status := asString(item["status"])
				if status == "" {
					status = "completed"
				}
				raws = append(raws, map[string]any{
					"type": "commandExecution", "id": asString(item["id"]),
					"command":          shellCommand(item["command"]),
					"aggregatedOutput": asString(item["aggregated_output"]),
					"status":           status,
				})
			case "FileChange":
				raws = append(raws, map[string]any{
					"type": "fileChange", "id": asString(item["id"]), "status": "completed",
					"changes": rolloutChanges(item["changes"]), "fromItem": true,
				})
			}
		}
	}
	out := []chat.Item{}
	for _, raw := range raws {
		// Newer rollouts record a change twice; keep the patch event.
		if patchEvents && raw["fromItem"] == true {
			continue
		}
		// Newer rollouts record messages as items too; keep the items.
		if itemMessages && raw["fromEvent"] == true {
			continue
		}
		item, ok := toItem(raw, true)
		if !ok {
			continue
		}
		if item.Kind == "tool" && item.Status == "running" {
			item.Status = "done"
		}
		out = append(out, item)
	}
	return out
}

// rolloutChanges turns a path-keyed change map into the server's list.
func rolloutChanges(v any) []any {
	byPath := asRecord(v)
	paths := make([]string, 0, len(byPath))
	for path := range byPath {
		paths = append(paths, path)
	}
	sort.Strings(paths)
	out := []any{}
	for _, path := range paths {
		change := asRecord(byPath[path])
		kind := asString(change["type"])
		diff := asString(change["unified_diff"])
		if diff == "" {
			diff = asString(change["content"])
		}
		k := map[string]any{"type": kind}
		if kind == "update" {
			k["move_path"] = change["move_path"]
		}
		out = append(out, map[string]any{"path": path, "kind": k, "diff": diff})
	}
	return out
}

// shellCommand is the command a shell was asked to run, without the shell.
func shellCommand(v any) string {
	if s := asString(v); s != "" {
		return s
	}
	parts := []string{}
	for _, p := range asArray(v) {
		parts = append(parts, asString(p))
	}
	if len(parts) == 3 && (parts[1] == "-lc" || parts[1] == "-c") {
		return parts[2]
	}
	return strings.Join(parts, " ")
}
