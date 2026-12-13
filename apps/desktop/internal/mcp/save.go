package mcp

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"qterm/internal/agentcli/core"
)

const saveCLITimeout = 60 * time.Second

// SaveServer persists an MCP server for the given agent adapter.
func SaveServer(adapterID string, in SaveInput) error {
	if in.AdapterID != "" && adapterID == "" {
		adapterID = in.AdapterID
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return fmt.Errorf("give the server a name")
	}
	scope := normalizeScope(in.Scope)
	switch strings.ToLower(strings.TrimSpace(adapterID)) {
	case "claude":
		return saveClaudeServer(name, scope, in)
	case "cursor":
		return saveCursorServer(name, in.Config, in.Previous)
	default:
		return fmt.Errorf("saving MCP servers is not supported for adapter %q", adapterID)
	}
}

// RemoveServer removes an MCP server for the given agent adapter.
func RemoveServer(adapterID, name, scope, projectPath string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("missing server name")
	}
	switch strings.ToLower(strings.TrimSpace(adapterID)) {
	case "claude":
		return removeClaudeServer(name, normalizeScope(scope), projectPath)
	case "cursor":
		return removeCursorServer(name)
	default:
		return fmt.Errorf("removing MCP servers is not supported for adapter %q", adapterID)
	}
}

func normalizeScope(scope Scope) Scope {
	switch strings.ToLower(strings.TrimSpace(scope)) {
	case ScopeProject:
		return ScopeProject
	case ScopeLocal:
		return ScopeLocal
	default:
		return ScopeUser
	}
}

func saveClaudeServer(name string, scope Scope, in SaveInput) error {
	if scope != ScopeUser && strings.TrimSpace(in.ProjectPath) == "" {
		return fmt.Errorf("no project is open")
	}
	bin, err := core.FirstBinary("claude")
	if err != nil {
		return err
	}

	var restored *ServerConfig
	if in.Previous != nil {
		prevName := strings.TrimSpace(in.Previous.Name)
		prevScope := normalizeScope(in.Previous.Scope)
		if prevName != "" {
			if cfg, ok := findClaudeConfig(prevName, prevScope, in.ProjectPath); ok {
				c := cfg
				restored = &c
			}
			if err := removeClaudeServer(prevName, prevScope, in.ProjectPath); err != nil {
				return err
			}
		}
	}

	if err := runClaudeMCP(bin, in.ProjectPath, scope, "add-json", name, toCLIJSON(in.Config)); err != nil {
		if in.Previous != nil && restored != nil {
			_ = runClaudeMCP(bin, in.ProjectPath, normalizeScope(in.Previous.Scope), "add-json",
				strings.TrimSpace(in.Previous.Name), toCLIJSON(*restored))
		}
		return err
	}
	return nil
}

func removeClaudeServer(name string, scope Scope, projectPath string) error {
	if scope != ScopeUser && strings.TrimSpace(projectPath) == "" {
		return fmt.Errorf("no active project")
	}
	bin, err := core.FirstBinary("claude")
	if err != nil {
		return err
	}
	return runClaudeMCP(bin, projectPath, scope, "remove", name)
}

func runClaudeMCP(bin, projectPath string, scope Scope, action string, args ...string) error {
	cliArgs := []string{"mcp", action}
	cliArgs = append(cliArgs, args...)
	cliArgs = append(cliArgs, "-s", string(scope))
	dir := ""
	if scope != ScopeUser {
		dir = projectPath
	}
	_, err := runCLIInDir(saveCLITimeout, dir, bin, cliArgs...)
	return err
}

func toCLIJSON(config ServerConfig) string {
	payload := map[string]any{}
	switch config.Type {
	case "http", "sse":
		payload["type"] = config.Type
		payload["url"] = config.URL
		if len(config.Headers) > 0 {
			payload["headers"] = config.Headers
		}
	default:
		payload["type"] = "stdio"
		payload["command"] = config.Command
		if config.Args != nil {
			payload["args"] = config.Args
		} else {
			payload["args"] = []string{}
		}
		if config.Env != nil {
			payload["env"] = config.Env
		} else {
			payload["env"] = map[string]string{}
		}
	}
	b, _ := json.Marshal(payload)
	return string(b)
}

func findClaudeConfig(name string, scope Scope, projectPath string) (ServerConfig, bool) {
	home := core.UserHomeDir()
	claudeJSON := filepath.Join(home, ".claude.json")
	switch scope {
	case ScopeUser:
		return readMCPServerFromFile(claudeJSON, name)
	case ScopeLocal:
		if projectPath == "" {
			return ServerConfig{}, false
		}
		return readClaudeLocalServer(claudeJSON, projectPath, name)
	case ScopeProject:
		if projectPath == "" {
			return ServerConfig{}, false
		}
		return readMCPServerFromFile(filepath.Join(projectPath, ".mcp.json"), name)
	default:
		return ServerConfig{}, false
	}
}

func readClaudeLocalServer(claudeJSON, projectPath, name string) (ServerConfig, bool) {
	root, err := readJSONMap(claudeJSON)
	if err != nil {
		return ServerConfig{}, false
	}
	projects, _ := root["projects"].(map[string]any)
	proj, _ := projects[projectPath].(map[string]any)
	servers, _ := proj["mcpServers"].(map[string]any)
	raw, ok := servers[name]
	if !ok {
		return ServerConfig{}, false
	}
	return parseRawServerConfig(raw)
}

func readMCPServerFromFile(path, name string) (ServerConfig, bool) {
	root, err := readJSONMap(path)
	if err != nil {
		return ServerConfig{}, false
	}
	servers, _ := root["mcpServers"].(map[string]any)
	raw, ok := servers[name]
	if !ok {
		return ServerConfig{}, false
	}
	return parseRawServerConfig(raw)
}

func parseRawServerConfig(raw any) (ServerConfig, bool) {
	m, ok := raw.(map[string]any)
	if !ok {
		return ServerConfig{}, false
	}
	cfg := ServerConfig{Type: "stdio", Env: map[string]string{}, Headers: map[string]string{}}
	if t, ok := m["type"].(string); ok && t != "" {
		cfg.Type = t
	}
	if cmd, ok := m["command"].(string); ok {
		cfg.Command = cmd
	}
	if url, ok := m["url"].(string); ok {
		cfg.URL = url
	}
	if args, ok := m["args"].([]any); ok {
		for _, a := range args {
			cfg.Args = append(cfg.Args, fmt.Sprint(a))
		}
	}
	if env, ok := m["env"].(map[string]any); ok {
		for k, v := range env {
			cfg.Env[k] = fmt.Sprint(v)
		}
	}
	if headers, ok := m["headers"].(map[string]any); ok {
		for k, v := range headers {
			cfg.Headers[k] = fmt.Sprint(v)
		}
	}
	if cfg.Type == "" {
		if cfg.URL != "" {
			cfg.Type = "http"
		} else {
			cfg.Type = "stdio"
		}
	}
	return cfg, true
}

func saveCursorServer(name string, config ServerConfig, previous *struct {
	Name  string
	Scope Scope
}) error {
	path := filepath.Join(core.UserHomeDir(), ".cursor", "mcp.json")
	root, err := readJSONMap(path)
	if err != nil && !os.IsNotExist(err) {
		root = map[string]any{}
	}
	if root == nil {
		root = map[string]any{}
	}
	servers, _ := root["mcpServers"].(map[string]any)
	if servers == nil {
		servers = map[string]any{}
	}
	if previous != nil {
		prevName := strings.TrimSpace(previous.Name)
		if prevName != "" && prevName != name {
			delete(servers, prevName)
		}
	}
	servers[name] = serverConfigToMap(config)
	root["mcpServers"] = servers
	return core.WriteConfigJSON(path, root)
}

func removeCursorServer(name string) error {
	path := filepath.Join(core.UserHomeDir(), ".cursor", "mcp.json")
	root, err := readJSONMap(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	servers, _ := root["mcpServers"].(map[string]any)
	if servers == nil {
		return nil
	}
	delete(servers, name)
	root["mcpServers"] = servers
	return core.WriteConfigJSON(path, root)
}

func serverConfigToMap(config ServerConfig) map[string]any {
	switch config.Type {
	case "http", "sse":
		out := map[string]any{
			"type": config.Type,
			"url":  config.URL,
		}
		if len(config.Headers) > 0 {
			out["headers"] = config.Headers
		}
		return out
	default:
		out := map[string]any{
			"type":    "stdio",
			"command": config.Command,
		}
		if config.Args != nil {
			out["args"] = config.Args
		} else {
			out["args"] = []string{}
		}
		if config.Env != nil {
			out["env"] = config.Env
		} else {
			out["env"] = map[string]string{}
		}
		return out
	}
}

func readJSONMap(path string) (map[string]any, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	if len(bytes.TrimSpace(b)) == 0 {
		return map[string]any{}, nil
	}
	var root map[string]any
	if err := json.Unmarshal(b, &root); err != nil {
		return nil, err
	}
	if root == nil {
		root = map[string]any{}
	}
	return root, nil
}

// runCLIInDir is like core.RunCLI but sets cmd.Dir when dir is non-empty.
func runCLIInDir(timeout time.Duration, dir, binary string, args ...string) (string, error) {
	if timeout <= 0 {
		timeout = core.DefaultToolsTimeout
	}
	core.EnsureUserPath()
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, binary, args...)
	if dir != "" {
		cmd.Dir = dir
	}
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	out := strings.TrimSpace(stdout.String())
	errOut := strings.TrimSpace(stderr.String())
	combined := out
	if errOut != "" {
		if combined != "" {
			combined += "\n" + errOut
		} else {
			combined = errOut
		}
	}
	if ctx.Err() == context.DeadlineExceeded {
		return combined, fmt.Errorf("%s timed out after %s", binary, timeout)
	}
	if err != nil {
		if combined != "" {
			return combined, fmt.Errorf("%s: %w\n%s", binary, err, combined)
		}
		return combined, fmt.Errorf("%s: %w", binary, err)
	}
	if out != "" {
		return out, nil
	}
	return errOut, nil
}
