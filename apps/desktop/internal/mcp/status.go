package mcp

import (
	"context"
	"os/exec"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode"
)

const listTimeout = 60 * time.Second
const statusCacheTTL = 5 * time.Minute

var leadingNonLetters = regexp.MustCompile(`^[^\p{L}]+`)

type statusCacheEntry struct {
	at      time.Time
	result  StatusResult
	cwdKey  string
	adapter string
}

var (
	statusMu    sync.Mutex
	statusCache = map[string]statusCacheEntry{}
)

func statusCacheKey(adapterID, cwd string) string {
	return strings.TrimSpace(adapterID) + "\x00" + strings.TrimSpace(cwd)
}

// ParseListOutput parses agent `mcp list` stdout into ServerStatus rows.
// Line shape: `name: target - statusText` (name never contains ": ").
func ParseListOutput(stdout, binary string) []ServerStatus {
	out := make([]ServerStatus, 0)
	for _, line := range strings.Split(stdout, "\n") {
		line = strings.TrimRight(line, "\r")
		nameEnd := strings.Index(line, ": ")
		statusAt := strings.LastIndex(line, " - ")
		if nameEnd <= 0 || statusAt <= nameEnd {
			continue
		}
		rawName := strings.TrimSpace(line[:nameEnd])
		target := strings.TrimSpace(line[nameEnd+2 : statusAt])
		status, detail := parseLiveStatus(line[statusAt+3:])
		server := classifyServer(rawName, target, status, detail, binary)
		out = append(out, server)
	}
	return out
}

func parseLiveStatus(text string) (LiveStatus, string) {
	plain := strings.TrimSpace(leadingNonLetters.ReplaceAllString(text, ""))
	lower := strings.ToLower(plain)
	switch {
	case strings.HasPrefix(lower, "connected"):
		return LiveConnected, ""
	case strings.Contains(lower, "needs authentication"):
		return LiveNeedsAuth, ""
	case strings.Contains(lower, "fail"):
		return LiveFailed, plain
	default:
		return LiveUnknown, plain
	}
}

func classifyServer(rawName, target string, status LiveStatus, detail, binary string) ServerStatus {
	login := func(name string) string {
		if binary == "" || !looksHTTP(target) {
			return ""
		}
		return shellQuote(binary) + " mcp login " + shellQuote(name)
	}
	if strings.HasPrefix(rawName, "plugin:") {
		parts := strings.Split(rawName, ":")
		plugin, name := "", rawName
		if len(parts) >= 3 {
			plugin = parts[1]
			name = parts[len(parts)-1]
		} else if len(parts) == 2 {
			name = parts[1]
			plugin = parts[1]
		}
		s := ServerStatus{
			Name: name, AgentName: rawName, Kind: KindPlugin, Plugin: plugin,
			Target: target, Status: status, AuthCommand: login(rawName),
		}
		if detail != "" {
			s.Detail = detail
		}
		return s
	}
	// Account-scoped connectors often look like "account.example Name".
	if i := strings.IndexByte(rawName, ' '); i > 0 {
		prefix := rawName[:i]
		if looksAccountPrefix(prefix) {
			s := ServerStatus{
				Name: strings.TrimSpace(rawName[i+1:]), AgentName: rawName, Kind: KindConnector,
				Target: target, Status: status, AuthCommand: login(rawName),
			}
			if detail != "" {
				s.Detail = detail
			}
			return s
		}
	}
	s := ServerStatus{
		Name: rawName, Kind: KindServer, Target: target, Status: status, AuthCommand: login(rawName),
	}
	if detail != "" {
		s.Detail = detail
	}
	return s
}

func looksAccountPrefix(s string) bool {
	if !strings.Contains(s, ".") {
		return false
	}
	for _, r := range s {
		if unicode.IsSpace(r) {
			return false
		}
	}
	return true
}

func looksHTTP(target string) bool {
	t := strings.ToLower(strings.TrimSpace(target))
	return strings.HasPrefix(t, "http://") || strings.HasPrefix(t, "https://")
}

func shellQuote(s string) string {
	if s == "" {
		return "''"
	}
	if !strings.ContainsAny(s, " \t\n'\"\\$`!") {
		return s
	}
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}

// ListStatus runs `{binary} mcp list` in cwd and caches the result briefly.
func ListStatus(adapterID, binary, cwd string, force bool) StatusResult {
	adapterID = strings.TrimSpace(adapterID)
	binary = strings.TrimSpace(binary)
	cwd = strings.TrimSpace(cwd)
	if binary == "" {
		return StatusResult{Supported: false, Servers: []ServerStatus{}, CheckedAt: nil}
	}
	key := statusCacheKey(adapterID, cwd)
	now := time.Now()
	if !force {
		statusMu.Lock()
		ent, ok := statusCache[key]
		statusMu.Unlock()
		if ok && now.Sub(ent.at) < statusCacheTTL {
			return ent.result
		}
	}

	ctx, cancel := context.WithTimeout(context.Background(), listTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, binary, "mcp", "list")
	if cwd != "" {
		cmd.Dir = cwd
	}
	out, err := cmd.CombinedOutput()
	stdout := string(out)
	checked := now.UnixMilli()
	res := StatusResult{Supported: true, CheckedAt: &checked, Servers: ParseListOutput(stdout, binary)}
	if err != nil && strings.TrimSpace(stdout) == "" {
		res.Error = strings.TrimSpace(err.Error())
		if res.Error == "" {
			res.Error = "Could not list MCP servers."
		}
		res.Servers = []ServerStatus{}
	}
	statusMu.Lock()
	statusCache[key] = statusCacheEntry{at: now, result: res, cwdKey: cwd, adapter: adapterID}
	statusMu.Unlock()
	return res
}

// ClearStatusCache drops cached probes (tests / after reconnect).
func ClearStatusCache() {
	statusMu.Lock()
	statusCache = map[string]statusCacheEntry{}
	statusMu.Unlock()
}
