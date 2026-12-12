package control

// terminalTools are the control tools for terminals: sessions running a shell
// rather than an agent. Listing, creating, typing into and renaming them is
// served by the stdio bridge; these cover reading, stopping and closing.
func terminalTools() []Tool {
	terminalID := map[string]any{
		"type":        "string",
		"description": "Terminal id from list_terminals.",
	}
	return []Tool{
		{
			Name:        "read_terminal_output",
			Description: "Read the tail of a terminal's output as plain text, and whether it is still running.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"terminalId"},
				"properties": map[string]any{
					"terminalId": terminalID,
					"maxChars":   map[string]any{"type": "number", "description": "Trailing characters to return. Default 4000, at most 100000."},
				},
			},
		},
		{
			Name:        "interrupt_terminal",
			Description: "Press Ctrl-C in a terminal: stops its foreground command. The terminal stays open.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"terminalId"},
				"properties": map[string]any{
					"terminalId": terminalID,
				},
			},
		},
		{
			Name:        "close_terminal",
			Description: "Close a terminal, killing whatever runs in it. Use it to clean up terminals you opened.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []any{"terminalId"},
				"properties": map[string]any{
					"terminalId": terminalID,
				},
			},
		},
	}
}
