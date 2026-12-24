package control

// TerminalHost serves the terminal tools, for every pane in the app whoever
// opened it. Reading the dev server the user already has running is the most
// common reason to want them.
type TerminalHost interface {
	ListTerminals(callerSessionID string, args map[string]any) (any, error)
	CreateTerminal(callerSessionID string, args map[string]any) (any, error)
	WriteTerminal(callerSessionID string, args map[string]any) (any, error)
	ReadTerminalOutput(callerSessionID string, args map[string]any) (any, error)
	InterruptTerminal(callerSessionID string, args map[string]any) (any, error)
	RenameTerminal(callerSessionID string, args map[string]any) (any, error)
	CloseTerminal(callerSessionID string, args map[string]any) (any, error)
}

type terminalTool struct {
	Tool
	run func(TerminalHost, string, map[string]any) (any, error)
}

func terminalIDProp(desc string) map[string]any {
	return map[string]any{"type": "string", "description": desc}
}

// terminalToolList is every terminal tool with what runs it.
var terminalToolList = []terminalTool{
	{Tool{
		Name:        "list_terminals",
		Description: "List the panes across the app: shells and what runs in them (dev servers, scripts), and the ones an agent runs in, whether you or the user opened them. Each says whether a command is running in it and how the last one ended.",
		InputSchema: objectSchema(nil, map[string]any{
			"projectId": map[string]any{"type": "string", "description": "Limit to one project. Omit for every project."},
		}),
	}, TerminalHost.ListTerminals},
	{Tool{
		Name:        "create_terminal",
		Description: "Open a terminal in a project (yours unless projectId says otherwise). With a command, it runs that shell line: use it for dev servers, builds and test runs you want the user to be able to watch. Without one, it is a shell you drive with write_terminal. Returns straight away; use read_terminal_output to see the output and how the command ended.",
		InputSchema: objectSchema(nil, map[string]any{
			"projectId": map[string]any{"type": "string", "description": "Project to open it in, from list_projects. Defaults to your own."},
			"name":      map[string]any{"type": "string", "description": "Name for the terminal, shown in the app."},
			"command":   map[string]any{"type": "string", "description": "Shell line to run. Omit for an interactive shell."},
			"cwd":       map[string]any{"type": "string", "description": "Folder to start in: absolute, ~/…, or relative to yours. Defaults to the project's own."},
		}),
	}, TerminalHost.CreateTerminal},
	{Tool{
		Name:        "write_terminal",
		Description: "Type into any terminal, as if at its keyboard. Set submit to press Return after it. To an agent in the chat view it is a message. Leave out terminalId for your own pane. The call returns straight away: use read_terminal_output to see the result.",
		InputSchema: objectSchema(nil, map[string]any{
			"terminalId": terminalIDProp("Terminal id from list_terminals or create_terminal. Defaults to your own."),
			"data":       map[string]any{"type": "string", "description": "Text to type."},
			"submit":     map[string]any{"type": "boolean", "description": "Press Return after the text."},
		}),
	}, TerminalHost.WriteTerminal},
	{Tool{
		Name:        "read_terminal_output",
		Description: "Read the tail of a terminal's output as plain text, whether a command is running in it, and how the last one ended.",
		InputSchema: objectSchema([]string{"terminalId"}, map[string]any{
			"terminalId": terminalIDProp("Terminal id from list_terminals."),
			"maxChars":   map[string]any{"type": "number", "description": "Trailing characters to return. Default 4000, at most 100000."},
		}),
	}, TerminalHost.ReadTerminalOutput},
	{Tool{
		Name:        "interrupt_terminal",
		Description: "Press Ctrl-C in a terminal: stops its foreground command, or the turn of the agent in it. The terminal stays open.",
		InputSchema: objectSchema([]string{"terminalId"}, map[string]any{
			"terminalId": terminalIDProp("Terminal id from list_terminals."),
		}),
	}, TerminalHost.InterruptTerminal},
	{Tool{
		Name:        "rename_terminal",
		Description: "Rename a terminal in the app, so a person can tell what it is for. Leave out terminalId to rename your own. Never use printf or OSC title sequences.",
		InputSchema: objectSchema([]string{"name"}, map[string]any{
			"terminalId": terminalIDProp("Terminal to rename. Defaults to your own."),
			"name":       map[string]any{"type": "string"},
		}),
	}, TerminalHost.RenameTerminal},
	{Tool{
		Name:        "close_terminal",
		Description: "Close any other terminal or session pane, killing whatever runs in it. Use it to clean up terminals you opened.",
		InputSchema: objectSchema([]string{"terminalId"}, map[string]any{
			"terminalId": terminalIDProp("Terminal id from list_terminals."),
		}),
	}, TerminalHost.CloseTerminal},
}

func terminalTools() []Tool {
	out := make([]Tool, 0, len(terminalToolList))
	for _, t := range terminalToolList {
		out = append(out, t.Tool)
	}
	return out
}

func runTerminalTool(host TerminalHost, name, caller string, args map[string]any) (any, error, bool) {
	for _, t := range terminalToolList {
		if t.Name == name {
			out, err := t.run(host, caller, args)
			return out, err, true
		}
	}
	return nil, nil, false
}
