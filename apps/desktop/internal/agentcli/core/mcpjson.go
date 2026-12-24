package core

import (
	"sort"

	"qterm/internal/jsonc"
)

// MCPShape is how an agent's JSON configuration lists its MCP servers, named
// by the key they sit under.
type MCPShape string

const (
	// MCPShapeServers is {"mcpServers": {name: {command, args, env | url}}}.
	MCPShapeServers MCPShape = "mcpServers"
	// MCPShapeTyped is {"mcp": {name: {type: "local"|"remote", command: [],
	// environment, url, enabled}}}.
	MCPShapeTyped MCPShape = "mcp"
)

// JSONMCP keeps MCP servers in a JSON configuration file, comments and all.
// Adapters embed or hold one; it does the reading and writing.
type JSONMCP struct {
	MCPFiles
	Shape MCPShape
	// URLKey is what a remote server's address is called; "url" when empty.
	URLKey string
}

// List returns the servers kept globally.
func (s JSONMCP) List() []ToolItem {
	return s.read(ExpandHome(s.Global), MCPScopeUser)
}

// ListProject returns the servers a project's own file adds.
func (s JSONMCP) ListProject(projectPath string) []ToolItem {
	path, err := s.path(MCPScopeProject, projectPath)
	if err != nil {
		return nil
	}
	return s.read(path, MCPScopeProject)
}

func (s JSONMCP) read(path, scope string) []ToolItem {
	doc := map[string]any{}
	if jsonc.ReadFile(path, &doc) != nil {
		return nil
	}
	servers, _ := doc[string(s.Shape)].(map[string]any)
	out := make([]ToolItem, 0, len(servers))
	for name, raw := range servers {
		entry, _ := raw.(map[string]any)
		item := ToolItem{
			ID: name, Name: name, Kind: ToolKindMCP, Source: path, Scope: scope,
			Enabled: entry["disabled"] != true && entry["enabled"] != false,
			System:  IsQtermToolID(name),
		}
		if server, ok := s.decode(entry); ok {
			item.Description = server.Summary()
			if !item.System {
				item.MCP = &server
			}
		}
		out = append(out, item)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

func (s JSONMCP) urlKey() string {
	if s.URLKey != "" {
		return s.URLKey
	}
	return "url"
}

func (s JSONMCP) decode(entry map[string]any) (MCPServer, bool) {
	// "url" is every agent's; the rest are spellings some use for it.
	for _, key := range []string{s.urlKey(), "url", "httpUrl", "serverUrl"} {
		url, _ := entry[key].(string)
		if url == "" {
			continue
		}
		kind := "http"
		if entry["type"] == "sse" {
			kind = "sse"
		}
		return MCPServer{Type: kind, URL: url, Headers: stringMap(entry["headers"])}, true
	}
	server := MCPServer{Type: "stdio"}
	switch cmd := entry["command"].(type) {
	case string:
		server.Command, server.Args = cmd, AsStringSlice(entry["args"])
	case []any:
		if words := AsStringSlice(cmd); len(words) > 0 {
			server.Command, server.Args = words[0], words[1:]
		}
	}
	server.Env = stringMap(entry["env"])
	if len(server.Env) == 0 {
		server.Env = stringMap(entry["environment"])
	}
	return server, server.Command != ""
}

// mcpEntryKeys are the fields encode writes; anything else an entry has (a
// timeout, a tool filter) is the user's and survives an edit.
var mcpEntryKeys = []string{
	"type", "command", "args", "env", "environment", "url", "httpUrl", "serverUrl", "headers",
}

func (s JSONMCP) encode(server MCPServer, known map[string]any) map[string]any {
	out := map[string]any{}
	for k, v := range known {
		out[k] = v
	}
	for _, k := range mcpEntryKeys {
		delete(out, k)
	}
	if s.Shape == MCPShapeTyped {
		if _, set := out["enabled"]; !set {
			out["enabled"] = true
		}
		if server.Remote() {
			out["type"], out["url"] = "remote", server.URL
			setMap(out, "headers", server.Headers)
			return out
		}
		out["type"] = "local"
		out["command"] = append([]string{server.Command}, server.Args...)
		setMap(out, "environment", server.Env)
		return out
	}
	if server.Remote() {
		out[s.urlKey()] = server.URL
		if s.urlKey() == "url" {
			out["type"] = server.Type
		}
		setMap(out, "headers", server.Headers)
		return out
	}
	out["command"] = server.Command
	if len(server.Args) > 0 {
		out["args"] = server.Args
	}
	setMap(out, "env", server.Env)
	return out
}

// SaveMCP implements MCPManager. A server moving between files is written to
// the new one before it leaves the old.
func (s JSONMCP) SaveMCP(edit MCPEdit) error {
	edit, err := CheckMCPEdit(edit)
	if err != nil {
		return err
	}
	to, from, err := s.ends(edit)
	if err != nil {
		return err
	}
	known := map[string]any{}
	if from != "" {
		known = s.entry(from, edit.PreviousName)
	}
	err = jsonc.EditFile(to, func(src []byte) ([]byte, error) {
		if from == to && edit.PreviousName != edit.Name {
			var err error
			if src, err = jsonc.Delete(src, string(s.Shape), edit.PreviousName); err != nil {
				return nil, err
			}
		}
		return jsonc.Set(src, s.encode(edit.Server, known), string(s.Shape), edit.Name)
	})
	if err != nil || from == "" || from == to {
		return err
	}
	return s.removeFrom(from, edit.PreviousName)
}

// RemoveMCP implements MCPManager.
func (s JSONMCP) RemoveMCP(name, scope, projectPath string) error {
	name, err := CheckMCPName(name)
	if err != nil {
		return err
	}
	path, err := s.path(scope, projectPath)
	if err != nil {
		return err
	}
	return s.removeFrom(path, name)
}

func (s JSONMCP) removeFrom(path, name string) error {
	return jsonc.EditFile(path, func(src []byte) ([]byte, error) {
		return jsonc.Delete(src, string(s.Shape), name)
	})
}

func (s JSONMCP) entry(path, name string) map[string]any {
	doc := map[string]any{}
	if jsonc.ReadFile(path, &doc) != nil {
		return nil
	}
	servers, _ := doc[string(s.Shape)].(map[string]any)
	entry, _ := servers[name].(map[string]any)
	return entry
}

func setMap(out map[string]any, key string, m map[string]string) {
	if len(m) > 0 {
		out[key] = m
	}
}

func stringMap(v any) map[string]string {
	m, _ := v.(map[string]any)
	out := map[string]string{}
	for k, raw := range m {
		if s, ok := raw.(string); ok {
			out[k] = s
		}
	}
	return out
}
