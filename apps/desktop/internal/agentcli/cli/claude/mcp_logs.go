package claude

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"

	"qterm/internal/agentcli/core"
)

// The CLI logs each server's connection per folder, one file per run:
//
//	<cache>/claude-cli-nodejs/<folder>/mcp-logs-<server>/<started>.jsonl

const (
	mcpLogFilesRead = 3
	mcpLogLinesKept = 200
	mcpLogBytesRead = 512 * 1024 // of each file, from its end
)

func mcpLogRoot() string {
	if runtime.GOOS == "darwin" {
		return filepath.Join(core.UserHomeDir(), "Library", "Caches", "claude-cli-nodejs")
	}
	cache := os.Getenv("XDG_CACHE_HOME")
	if cache == "" {
		cache = filepath.Join(core.UserHomeDir(), ".cache")
	}
	return filepath.Join(cache, "claude-cli-nodejs")
}

// MCPLogDir implements core.MCPLogKeeper.
func (adapter) MCPLogDir(cwd, server string) string {
	name := "mcp-logs-" + strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			return r
		}
		return '-'
	}, server)
	dir := filepath.Join(mcpLogRoot(), encodeProjectPath(cwd), name)
	if _, err := os.Stat(dir); err != nil {
		// The CLI goes by the folder's real path.
		if real := filepath.Join(mcpLogRoot(), encodeProjectPath(resolvedPath(cwd)), name); real != dir {
			return real
		}
	}
	return dir
}

// ReadMCPLog implements core.MCPLogKeeper.
func (a adapter) ReadMCPLog(cwd, server string) []core.MCPLogLine {
	files, _ := filepath.Glob(filepath.Join(a.MCPLogDir(cwd, server), "*.jsonl"))
	sort.Strings(files) // named by when each run started
	var lines []core.MCPLogLine
	for _, path := range files[max(0, len(files)-mcpLogFilesRead):] {
		text, _, err := readTail(path, mcpLogBytesRead)
		if err != nil {
			continue
		}
		for raw := range strings.SplitSeq(text, "\n") {
			var entry struct {
				Debug     json.RawMessage `json:"debug"`
				Error     json.RawMessage `json:"error"`
				Timestamp string          `json:"timestamp"`
			}
			if json.Unmarshal([]byte(raw), &entry) != nil {
				continue // empty, or cut off mid-write
			}
			message, failed := entry.Debug, false
			if entry.Error != nil {
				message, failed = entry.Error, true
			}
			if message == nil {
				continue
			}
			text := string(message)
			var plain string
			if json.Unmarshal(message, &plain) == nil {
				text = plain
			}
			lines = append(lines, core.MCPLogLine{At: core.ParseTimeMS(entry.Timestamp), Text: text, Error: failed})
		}
	}
	return lines[max(0, len(lines)-mcpLogLinesKept):]
}
