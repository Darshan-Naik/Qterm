package claude

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"

	"qterm/internal/chat"
)

// Background tasks as the pane beside the chat shows them: a sub-agent's own
// conversation read from its record, or the tail of a command's output, and
// what each has spent.

// How much of a command's output the pane shows.
const taskOutputTail = 16 * 1024

// How many status lines a delegating call keeps.
const maxProgressLines = 30

// The result of a call that put a command in the background names the file
// its output goes to.
var outputFileRE = regexp.MustCompile("(/[^\\s\"'`]+\\.output)\\b")

// Where each background command writes its output, by task id. Module-wide
// rather than per connection: a task read back from history (after a
// restart) has no live connection that watched it start.
var outputFiles sync.Map

func rememberOutputFile(taskID, path string) {
	if taskID != "" && path != "" {
		outputFiles.Store(taskID, path)
	}
}

func outputFileOf(taskID string) string {
	if v, ok := outputFiles.Load(taskID); ok {
		return v.(string)
	}
	return ""
}

func toUsage(v any) *chat.TaskUsage {
	u := rec(v)
	if len(u) == 0 {
		return nil
	}
	return &chat.TaskUsage{
		Tokens:     intOf(u["total_tokens"]),
		ToolUses:   intOf(u["tool_uses"]),
		DurationMs: int64(intOf(u["duration_ms"])),
	}
}

// step adds a sub-agent's one-line status to the call that delegated to it.
func (t *toolTracker) step(id, line string) {
	call, ok := t.calls[id]
	line = strings.TrimSpace(line)
	if !ok || line == "" {
		return
	}
	if n := len(call.Progress); n > 0 && call.Progress[n-1] == line {
		return
	}
	progress := append(append([]string(nil), call.Progress...), line)
	if len(progress) > maxProgressLines {
		progress = progress[len(progress)-maxProgressLines:]
	}
	call.Progress = progress
	t.calls[id] = call
	t.emit(call)
}

// ReadTask is what a background task has done so far.
func (c *connection) ReadTask(taskID, kind string) (chat.TaskLog, error) {
	unavailable := chat.TaskLog{Kind: "unavailable"}
	if taskID == "" {
		return unavailable, nil
	}
	c.mu.Lock()
	session := c.sessionID
	if session == "" {
		session = c.opts.ResumeID
	}
	agentType := c.agentTypes[taskID]
	usage := c.usageByTask[taskID]
	c.mu.Unlock()

	if kind == "agent" {
		path := subagentPath(c.opts.Cwd, session, taskID)
		if path == "" {
			return unavailable, nil
		}
		items, model, err := readSubagent(path)
		if err != nil || len(items) == 0 {
			return unavailable, nil
		}
		return chat.TaskLog{Kind: "agent", Items: items, Model: model, AgentType: agentType, Usage: usage}, nil
	}
	file := outputFileOf(taskID)
	if file == "" {
		return unavailable, nil
	}
	out, truncated, err := readTail(file, taskOutputTail)
	if err != nil {
		return unavailable, nil
	}
	return chat.TaskLog{Kind: "command", Output: out, Truncated: truncated}, nil
}

// StopTask stops one background task.
func (c *connection) StopTask(taskID string) error {
	if taskID == "" {
		return errors.New("Need a task.")
	}
	_, err := c.request("stop_task", map[string]any{"task_id": taskID}, controlTimeout)
	return err
}

var safeTaskID = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)

// subagentPath is where a sub-agent's own record is: beside its parent
// conversation's, under <session>/subagents/agent-<id>.jsonl.
func subagentPath(cwd, sessionID, agentID string) string {
	if !safeTaskID.MatchString(agentID) {
		return ""
	}
	parent := transcriptPath(cwd, sessionID)
	if parent == "" {
		return ""
	}
	p := filepath.Join(strings.TrimSuffix(parent, ".jsonl"), "subagents", "agent-"+agentID+".jsonl")
	if st, err := os.Stat(p); err == nil && !st.IsDir() {
		return p
	}
	return ""
}

// readSubagent reads a sub-agent's record as timeline items, in the order it
// was written (it has no branches), and the model it ran on last.
func readSubagent(path string) ([]chat.Item, string, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, "", err
	}
	defer f.Close()
	var entries []transcriptEntry
	model := ""
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 256*1024), 64*1024*1024)
	for sc.Scan() {
		var e transcriptEntry
		if json.Unmarshal(sc.Bytes(), &e) != nil || e.UUID == "" || e.IsMeta {
			continue
		}
		if e.Type != "user" && e.Type != "assistant" {
			continue
		}
		if e.Type == "assistant" {
			var m struct {
				Model string `json:"model"`
			}
			if json.Unmarshal(e.Message, &m) == nil && m.Model != "" && m.Model != syntheticModel {
				model = m.Model
			}
		}
		entries = append(entries, e)
	}
	if err := sc.Err(); err != nil {
		return nil, "", err
	}
	return transcriptItems(entries), model, nil
}

// readTail is the last max bytes of a file, and whether there was more.
func readTail(path string, max int64) (string, bool, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", false, err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return "", false, err
	}
	size := st.Size()
	n := size
	if n > max {
		n = max
	}
	buf := make([]byte, n)
	if _, err := f.ReadAt(buf, size-n); err != nil && err != io.EOF {
		return "", false, err
	}
	return strings.ToValidUTF8(string(buf), ""), size > n, nil
}
