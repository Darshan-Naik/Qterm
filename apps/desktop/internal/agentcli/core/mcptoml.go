package core

import (
	"fmt"
	"os"
	"slices"
	"sort"
	"strings"

	"qterm/internal/jsonc"
)

// mcpTables is the table MCP servers sit under in a TOML configuration.
const mcpTables = "mcp_servers"

// TOMLMCP keeps MCP servers in [mcp_servers.<name>] tables of a TOML
// configuration. Only the tables of the server being changed are rewritten.
type TOMLMCP struct {
	MCPFiles
	// HeadersKey is what a remote server's headers are called.
	HeadersKey string
}

// tomlTable is one [header] and the lines under it, as they are in the file.
type tomlTable struct {
	path []string // nil for the lines before the first header
	text string
}

// tomlEntry is one key of a table: its name, value and the source lines.
type tomlEntry struct {
	key, value, text string
}

// List returns the servers kept globally.
func (s TOMLMCP) List() []ToolItem {
	return s.read(ExpandHome(s.Global), MCPScopeUser)
}

// ListProject returns the servers a project's own file adds.
func (s TOMLMCP) ListProject(projectPath string) []ToolItem {
	path, err := s.path(MCPScopeProject, projectPath)
	if err != nil {
		return nil
	}
	return s.read(path, MCPScopeProject)
}

func (s TOMLMCP) read(path, scope string) []ToolItem {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	tables := splitTables(string(b))
	var out []ToolItem
	for _, name := range serverNames(tables) {
		server, enabled := s.decode(tables, name)
		item := ToolItem{
			ID: name, Name: name, Kind: ToolKindMCP, Source: path, Scope: scope,
			Enabled: enabled, System: IsQtermToolID(name), Description: server.Summary(),
		}
		if !item.System && server.Validate() == nil {
			item.MCP = &server
		}
		out = append(out, item)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

func serverNames(tables []tomlTable) []string {
	var names []string
	for _, t := range tables {
		if name := t.server(); name != "" && !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	return names
}

func (s TOMLMCP) decode(tables []tomlTable, name string) (MCPServer, bool) {
	server := MCPServer{Type: "stdio", Env: map[string]string{}, Headers: map[string]string{}}
	enabled := true
	for _, t := range tables {
		if t.server() != name {
			continue
		}
		entries := t.entries()
		if len(t.path) == 3 {
			into := map[string]map[string]string{"env": server.Env, s.HeadersKey: server.Headers}[t.path[2]]
			for _, e := range entries {
				if v, ok := tomlString(e.value); ok && into != nil {
					into[e.key] = v
				}
			}
			continue
		}
		if len(t.path) > 3 {
			continue
		}
		for _, e := range entries {
			switch e.key {
			case "command":
				server.Command, _ = tomlString(e.value)
			case "url":
				server.URL, _ = tomlString(e.value)
			case "args":
				server.Args = tomlStrings(e.value)
			case "env":
				tomlInlineTable(e.value, server.Env)
			case s.HeadersKey:
				tomlInlineTable(e.value, server.Headers)
			case "enabled":
				enabled = strings.TrimSpace(e.value) != "false"
			}
		}
	}
	if server.URL != "" {
		server.Type = "http"
	}
	return server, enabled
}

// SaveMCP implements MCPManager. A server moving between files is written to
// the new one before it leaves the old.
func (s TOMLMCP) SaveMCP(edit MCPEdit) error {
	edit, err := CheckMCPEdit(edit)
	if err != nil {
		return err
	}
	if edit.Server.Type == "sse" {
		return fmt.Errorf("This agent can’t use SSE servers. Pick HTTP.")
	}
	to, from, err := s.ends(edit)
	if err != nil {
		return err
	}
	replaces := edit.Name
	if from == to {
		replaces = edit.PreviousName
	}
	err = editTables(to, func(tables []tomlTable) ([]tomlTable, error) {
		if replaces != edit.Name && slices.Contains(serverNames(tables), edit.Name) {
			return nil, fmt.Errorf("There is already a server called %s.", edit.Name)
		}
		return s.put(tables, replaces, edit.Name, edit.Server), nil
	})
	if err != nil || from == "" || from == to {
		return err
	}
	return editTables(from, dropServer(edit.PreviousName))
}

// RemoveMCP implements MCPManager.
func (s TOMLMCP) RemoveMCP(name, scope, projectPath string) error {
	name, err := CheckMCPName(name)
	if err != nil {
		return err
	}
	path, err := s.path(scope, projectPath)
	if err != nil {
		return err
	}
	return editTables(path, dropServer(name))
}

func dropServer(name string) func([]tomlTable) ([]tomlTable, error) {
	return func(tables []tomlTable) ([]tomlTable, error) {
		kept := []tomlTable{}
		for _, t := range tables {
			if t.server() == name {
				t = tomlTable{text: t.notesAfter()}
			}
			kept = append(kept, t)
		}
		return kept, nil
	}
}

// server is the MCP server a table belongs to, "" for the rest.
func (t tomlTable) server() string {
	if len(t.path) >= 2 && t.path[0] == mcpTables {
		return t.path[1]
	}
	return ""
}

func editTables(path string, change func([]tomlTable) ([]tomlTable, error)) error {
	return jsonc.EditFile(path, func(src []byte) ([]byte, error) {
		tables := splitTables(string(src))
		for _, t := range tables {
			if t.inlineServers() {
				return nil, fmt.Errorf("The servers in %s are written inline. Edit it by hand.", path)
			}
		}
		tables, err := change(tables)
		if err != nil {
			return nil, err
		}
		var b strings.Builder
		for _, t := range tables {
			b.WriteString(t.text)
		}
		return []byte(b.String()), nil
	})
}

// inlineServers reports servers set as values rather than tables.
func (t tomlTable) inlineServers() bool {
	root := len(t.path) == 0
	section := len(t.path) == 1 && t.path[0] == mcpTables
	if !root && !section {
		return false
	}
	for _, e := range t.entries() {
		if section || e.key == mcpTables || strings.HasPrefix(e.key, mcpTables+".") {
			return true
		}
	}
	return false
}

// put writes the server where its tables were, or at the end. Settings the
// app doesn't know (a timeout, tool approvals) are kept.
func (s TOMLMCP) put(tables []tomlTable, from, name string, server MCPServer) []tomlTable {
	kept, at := []tomlTable{}, -1
	extra, notes := "", ""
	for _, t := range tables {
		if t.server() != from {
			kept = append(kept, t)
			continue
		}
		if at < 0 {
			at = len(kept)
		}
		switch {
		case len(t.path) == 2:
			for _, e := range t.entries() {
				if !slices.Contains([]string{"command", "args", "env", "url", s.HeadersKey}, e.key) {
					extra += e.text
				}
			}
		case len(t.path) == 3 && (t.path[2] == "env" || t.path[2] == s.HeadersKey):
			// Written back inline with the server.
			notes += t.notesAfter()
			continue
		default:
			_, body, _ := strings.Cut(t.text, "\n")
			path := append([]string{mcpTables, name}, t.path[2:]...)
			kept = append(kept, tomlTable{path: path, text: tomlHeader(path) + body})
			continue
		}
		notes += t.notesAfter()
	}
	var b strings.Builder
	if at < 0 {
		at = len(kept)
		if at > 0 && !strings.HasSuffix(kept[at-1].text, "\n\n") {
			if !strings.HasSuffix(kept[at-1].text, "\n") {
				b.WriteString("\n")
			}
			b.WriteString("\n")
		}
	}
	path := []string{mcpTables, name}
	b.WriteString(tomlHeader(path))
	if server.Remote() {
		fmt.Fprintf(&b, "url = %s\n", tomlQuote(server.URL))
		writeInlineTable(&b, s.HeadersKey, server.Headers)
	} else {
		fmt.Fprintf(&b, "command = %s\n", tomlQuote(server.Command))
		if len(server.Args) > 0 {
			quoted := make([]string, len(server.Args))
			for i, a := range server.Args {
				quoted[i] = tomlQuote(a)
			}
			fmt.Fprintf(&b, "args = [%s]\n", strings.Join(quoted, ", "))
		}
		writeInlineTable(&b, "env", server.Env)
	}
	b.WriteString(extra)
	if at < len(kept) {
		b.WriteString("\n")
	}
	b.WriteString(notes)
	return slices.Insert(kept, at, tomlTable{path: path, text: b.String()})
}

func writeInlineTable(b *strings.Builder, key string, m map[string]string) {
	if len(m) == 0 {
		return
	}
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	pairs := make([]string, len(keys))
	for i, k := range keys {
		pairs[i] = tomlQuote(k) + " = " + tomlQuote(m[k])
	}
	fmt.Fprintf(b, "%s = { %s }\n", key, strings.Join(pairs, ", "))
}

// MCPInlineTOML is servers as the value of mcp_servers, on one line.
func MCPInlineTOML(servers []NamedMCPServer) string {
	entries := make([]string, len(servers))
	for i, s := range servers {
		args := make([]string, len(s.Args))
		for j, arg := range s.Args {
			args[j] = tomlQuote(arg)
		}
		var env strings.Builder
		writeInlineTable(&env, "env", s.Env)
		entry := "command = " + tomlQuote(s.Command) + ", args = [" + strings.Join(args, ", ") + "]"
		if env.Len() > 0 {
			entry += ", " + strings.TrimSpace(env.String())
		}
		entries[i] = tomlQuote(s.Name) + " = { " + entry + " }"
	}
	return "{ " + strings.Join(entries, ", ") + " }"
}
