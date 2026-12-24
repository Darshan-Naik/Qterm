package core

import "sort"

// PromptItems is what a prompt can call by name: the agent's "/" commands and
// skills, and the MCP servers it can be pointed at.
type PromptItems struct {
	Commands []ChatCommand `json:"commands"`
	Servers  []ToolPart    `json:"servers"`
}

// PromptLister is an optional Tooling extra: the user's skills and plugins in
// force in a folder, read from disk alone. Listing tools for Settings may run
// the CLI, which is too slow for a menu that opens while typing.
type PromptLister interface {
	ListForPrompt(projectPath string) []ToolItem
}

// PromptItemsFrom picks the skills and MCP servers out of installed tools. A
// plugin's skills go under its name, as agents list them.
func PromptItemsFrom(tools []ToolItem) PromptItems {
	out := PromptItems{Commands: []ChatCommand{}, Servers: []ToolPart{}}
	commands, servers := map[string]bool{}, map[string]bool{}
	command := func(name, description string) {
		if name == "" || commands[name] {
			return
		}
		commands[name] = true
		out.Commands = append(out.Commands, ChatCommand{Name: name, Description: description})
	}
	server := func(p ToolPart) {
		if p.Name == "" || servers[p.Name] {
			return
		}
		servers[p.Name] = true
		out.Servers = append(out.Servers, p)
	}
	for _, t := range tools {
		// The app's own bridge is there for agents, not for prompts.
		if !t.Enabled || t.Available || t.System {
			continue
		}
		switch t.Kind {
		case ToolKindSkill:
			command(t.Name, t.Description)
		case ToolKindMCP:
			server(ToolPart{Name: t.Name, Description: t.Description})
		case ToolKindPlugin, ToolKindExtension:
			for _, s := range t.Skills {
				command(t.Name+":"+s.Name, s.Description)
			}
			for _, m := range t.MCPServers {
				server(m)
			}
		}
	}
	sort.SliceStable(out.Commands, func(i, j int) bool { return out.Commands[i].Name < out.Commands[j].Name })
	sort.SliceStable(out.Servers, func(i, j int) bool { return out.Servers[i].Name < out.Servers[j].Name })
	return out
}
