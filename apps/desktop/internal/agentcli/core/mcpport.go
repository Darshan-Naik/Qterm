package core

import (
	"encoding/json"
	"os"
	"regexp"
	"strings"
)

// MCPPorter reads a server of the user's own configuration as it can be run by
// someone else than the agent. ok is false for one with settings only the agent
// knows what to do with: it would not work the same anywhere else.
type MCPPorter interface {
	PortMCP(name string) (server MCPServer, ok bool)
}

// PortableMCP is PortMCP for any manager: one that isn't an MCPPorter has
// nothing to move.
func PortableMCP(m MCPManager, name string) (MCPServer, bool) {
	p, ok := m.(MCPPorter)
	if !ok {
		return MCPServer{}, false
	}
	return p.PortMCP(name)
}

// agentsOwnMCPKeys say how to start or reach a server in a way MCPServer has no
// place for. Others an entry may have (a timeout, which tools to offer) only
// say how the agent uses it.
var agentsOwnMCPKeys = []string{
	"cwd", "envFile", "headersHelper", "auth", "oauth", "authProviderType", "experimental_environment",
}

// bareRef is a whole value that is one of the user's variables, as Gemini has it.
var bareRef = regexp.MustCompile(`^\$([A-Za-z_][A-Za-z0-9_]*)$`)

// PortMCP implements MCPPorter.
func (s JSONMCP) PortMCP(name string) (MCPServer, bool) {
	entry := s.entry(ExpandHome(s.Global), name)
	for _, key := range agentsOwnMCPKeys {
		if entry[key] != nil {
			return MCPServer{}, false
		}
	}
	// A way of naming variables and files that is its own.
	if raw, _ := json.Marshal(entry); s.Shape == MCPShapeTyped && strings.Contains(string(raw), "{env:") || strings.Contains(string(raw), "{file:") {
		return MCPServer{}, false
	}
	server, ok := s.decode(entry)
	for _, m := range []map[string]string{server.Env, server.Headers} {
		for key, value := range m {
			m[key] = bareRef.ReplaceAllString(value, "$${$1}")
		}
	}
	return server, ok && server.Validate() == nil
}

// PortMCP implements MCPPorter. Keys it names by a variable come along as that.
func (s TOMLMCP) PortMCP(name string) (MCPServer, bool) {
	b, err := os.ReadFile(ExpandHome(s.Global))
	if err != nil {
		return MCPServer{}, false
	}
	tables := splitTables(string(b))
	server, _ := s.decode(tables, name)
	named := map[string]string{}
	for _, t := range tables {
		if t.server() != name {
			continue
		}
		if len(t.path) == 3 {
			for _, key := range agentsOwnMCPKeys {
				if t.path[2] == key {
					return MCPServer{}, false
				}
			}
			if t.path[2] == "env_http_headers" {
				for _, e := range t.entries() {
					named[e.key], _ = tomlString(e.value)
				}
			}
			continue
		}
		if len(t.path) > 3 {
			continue
		}
		for _, e := range t.entries() {
			for _, key := range agentsOwnMCPKeys {
				if e.key == key || strings.HasPrefix(e.key, key+".") {
					return MCPServer{}, false
				}
			}
			switch e.key {
			case "env_http_headers":
				tomlInlineTable(e.value, named)
			case "bearer_token_env_var":
				if variable, ok := tomlString(e.value); ok {
					server.Headers["Authorization"] = "Bearer ${" + variable + "}"
				}
			}
		}
	}
	for header, variable := range named {
		server.Headers[header] = "${" + variable + "}"
	}
	return server, server.Validate() == nil
}
