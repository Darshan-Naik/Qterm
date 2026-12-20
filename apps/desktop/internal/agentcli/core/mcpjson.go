package core

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// MCP servers kept in a JSON (or JSONC) file the agent reads. Two shapes:
//   - MCPShapeServers: `{ "mcpServers": { name: { command, args, env | url, headers } } }`
//   - MCPShapeMCP:     `{ "mcp": { name: { type: local|remote, command: [...], environment | url, headers, enabled } } }`
const (
	MCPShapeServers = "mcpServers"
	MCPShapeMCP     = "mcp"
)

// MCPServerSpec is how to start or reach one MCP server.
type MCPServerSpec struct {
	Type    string            `json:"type"` // stdio | http | sse
	Command string            `json:"command,omitempty"`
	Args    []string          `json:"args,omitempty"`
	Env     map[string]string `json:"env,omitempty"`
	URL     string            `json:"url,omitempty"`
	Headers map[string]string `json:"headers,omitempty"`
}

// MCPFileStore is implemented by adapters whose MCP servers live in a JSON
// file the app can edit directly. MCPFile returns that file for a scope
// ("user" or "project") and its shape, or an error when the scope has none.
type MCPFileStore interface {
	MCPFile(scope, projectPath string) (path, shape string, err error)
}

// AsMCPFileStore returns the adapter's MCP file store, when it has one.
func AsMCPFileStore(a Adapter) (MCPFileStore, bool) {
	s, ok := a.(MCPFileStore)
	return s, ok && s != nil
}

// StripJSONC drops // and /* */ comments and trailing commas outside
// strings, so hand-edited configs still parse (URLs keep their //).
func StripJSONC(raw []byte) []byte {
	out := make([]byte, 0, len(raw))
	inString, escaped := false, false
	for i := 0; i < len(raw); i++ {
		ch := raw[i]
		if inString {
			out = append(out, ch)
			switch {
			case escaped:
				escaped = false
			case ch == '\\':
				escaped = true
			case ch == '"':
				inString = false
			}
			continue
		}
		if ch == '"' {
			inString = true
			out = append(out, ch)
			continue
		}
		if ch == '/' && i+1 < len(raw) && raw[i+1] == '/' {
			for i+1 < len(raw) && raw[i+1] != '\n' {
				i++
			}
			continue
		}
		if ch == '/' && i+1 < len(raw) && raw[i+1] == '*' {
			i += 2
			for i+1 < len(raw) && !(raw[i] == '*' && raw[i+1] == '/') {
				i++
			}
			i++
			continue
		}
		if ch == ',' {
			j := i + 1
			for j < len(raw) && (raw[j] == ' ' || raw[j] == '\t' || raw[j] == '\n' || raw[j] == '\r') {
				j++
			}
			if j < len(raw) && (raw[j] == '}' || raw[j] == ']') {
				continue
			}
		}
		out = append(out, ch)
	}
	return out
}

// readJSONCObject reads a config file's root object; a missing or empty file
// is an empty object.
func readJSONCObject(path string) (map[string]any, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return map[string]any{}, nil
		}
		return nil, err
	}
	if strings.TrimSpace(string(b)) == "" {
		return map[string]any{}, nil
	}
	var root any
	if err := json.Unmarshal(StripJSONC(b), &root); err != nil {
		return nil, fmt.Errorf("invalid JSON in %s: %w", path, err)
	}
	obj, ok := root.(map[string]any)
	if !ok {
		return nil, fmt.Errorf("%s must hold a JSON object", path)
	}
	return obj, nil
}

// writeJSONAtomic writes through a temp file so a failed write can't leave
// the agent's config half written.
func writeJSONAtomic(path string, v any) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".mcp-*.tmp")
	if err != nil {
		return err
	}
	name := tmp.Name()
	if _, err := tmp.Write(append(data, '\n')); err != nil {
		_ = tmp.Close()
		_ = os.Remove(name)
		return err
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(name)
		return err
	}
	if err := os.Rename(name, path); err != nil {
		_ = os.Remove(name)
		return err
	}
	return nil
}

func stringMap(v any) map[string]string {
	m, _ := v.(map[string]any)
	out := map[string]string{}
	for k, val := range m {
		if s, ok := val.(string); ok {
			out[k] = s
		}
	}
	return out
}

func stringSlice(v any) []string {
	arr, _ := v.([]any)
	out := make([]string, 0, len(arr))
	for _, x := range arr {
		out = append(out, fmt.Sprint(x))
	}
	return out
}

// parseMCPEntry reads one server entry: its spec (nil when unreadable),
// whether it is on, and a short description.
func parseMCPEntry(raw any, shape string) (*MCPServerSpec, bool, string) {
	cfg, _ := raw.(map[string]any)
	if cfg == nil {
		cfg = map[string]any{}
	}
	str := func(k string) string { s, _ := cfg[k].(string); return s }
	stdio := func(cmd string, args []string, env map[string]string) (*MCPServerSpec, string) {
		desc := cmd
		if len(args) > 0 {
			desc += " …"
		}
		return &MCPServerSpec{Type: "stdio", Command: cmd, Args: args, Env: env}, desc
	}
	envOf := func(keys ...string) map[string]string {
		for _, k := range keys {
			if _, ok := cfg[k]; ok {
				return stringMap(cfg[k])
			}
		}
		return map[string]string{}
	}

	if shape == MCPShapeMCP {
		enabled := cfg["enabled"] != false
		url := str("url")
		if str("type") == "remote" || url != "" {
			if url == "" {
				return nil, enabled, ""
			}
			return &MCPServerSpec{Type: "http", URL: url, Headers: stringMap(cfg["headers"])}, enabled, "http · " + url
		}
		if parts := stringSlice(cfg["command"]); len(parts) > 0 {
			spec, desc := stdio(parts[0], parts[1:], envOf("environment", "env"))
			return spec, enabled, desc
		}
		if cmd := str("command"); cmd != "" {
			spec, desc := stdio(cmd, stringSlice(cfg["args"]), envOf("environment", "env"))
			return spec, enabled, desc
		}
		return nil, enabled, ""
	}

	enabled := cfg["disabled"] != true && cfg["enabled"] != false
	url := str("url")
	if url == "" {
		url = str("serverUrl")
	}
	if url != "" {
		typ := "http"
		if str("type") == "sse" {
			typ = "sse"
		}
		return &MCPServerSpec{Type: typ, URL: url, Headers: stringMap(cfg["headers"])}, enabled, typ + " · " + url
	}
	if cmd := str("command"); cmd != "" {
		spec, desc := stdio(cmd, stringSlice(cfg["args"]), envOf("env", "environment"))
		return spec, enabled, desc
	}
	if parts := stringSlice(cfg["command"]); len(parts) > 0 {
		spec, desc := stdio(parts[0], parts[1:], envOf("env", "environment"))
		return spec, enabled, desc
	}
	return nil, enabled, ""
}

func serializeMCPEntry(spec MCPServerSpec, shape string) map[string]any {
	remote := spec.Type == "http" || spec.Type == "sse"
	if shape == MCPShapeMCP {
		if !remote {
			out := map[string]any{"type": "local", "command": append([]string{spec.Command}, spec.Args...), "enabled": true}
			if len(spec.Env) > 0 {
				out["environment"] = spec.Env
			}
			return out
		}
		out := map[string]any{"type": "remote", "url": spec.URL, "enabled": true}
		if len(spec.Headers) > 0 {
			out["headers"] = spec.Headers
		}
		return out
	}
	if !remote {
		out := map[string]any{"command": spec.Command}
		if len(spec.Args) > 0 {
			out["args"] = spec.Args
		}
		if len(spec.Env) > 0 {
			out["env"] = spec.Env
		}
		return out
	}
	out := map[string]any{"type": spec.Type, "url": spec.URL}
	if len(spec.Headers) > 0 {
		out["headers"] = spec.Headers
	}
	return out
}

// ReadMCPServersFile lists the MCP servers in a JSON config file as tool
// items. An unreadable file lists nothing.
func ReadMCPServersFile(path, shape, scope string) []ToolItem {
	root, err := readJSONCObject(path)
	if err != nil {
		return nil
	}
	section, _ := root[shape].(map[string]any)
	out := make([]ToolItem, 0, len(section))
	for name, entry := range section {
		_, enabled, desc := parseMCPEntry(entry, shape)
		out = append(out, ToolItem{
			ID: name, Name: name, Kind: ToolKindMCP, Source: path,
			Description: Clip(desc, 200), Enabled: enabled, Scope: scope,
			System: IsQtermToolID(name),
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

// SaveMCPServerFile adds or replaces a server, dropping previousName when the
// server was renamed. Other keys in the file are kept.
func SaveMCPServerFile(path, shape, name, previousName string, spec MCPServerSpec) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("give the server a name")
	}
	root, err := readJSONCObject(path)
	if err != nil {
		return err
	}
	section, _ := root[shape].(map[string]any)
	if section == nil {
		section = map[string]any{}
	}
	if prev := strings.TrimSpace(previousName); prev != "" && prev != name {
		delete(section, prev)
	}
	section[name] = serializeMCPEntry(spec, shape)
	root[shape] = section
	return writeJSONAtomic(path, root)
}

// RemoveMCPServerFile drops a server; a missing file or server is no error.
func RemoveMCPServerFile(path, shape, name string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("missing server name")
	}
	if _, err := os.Stat(path); os.IsNotExist(err) {
		return nil
	}
	root, err := readJSONCObject(path)
	if err != nil {
		return err
	}
	section, _ := root[shape].(map[string]any)
	if _, ok := section[name]; !ok {
		return nil
	}
	delete(section, name)
	root[shape] = section
	return writeJSONAtomic(path, root)
}
