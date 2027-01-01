package main

import (
	"os"

	"qterm/internal/agentcli/bridge"
	"qterm/internal/qtcli"
)

// runCommand runs what the binary does besides being the app: the tool server
// its agents start, and the command line that drives a running one.
func runCommand(args []string) bool {
	if len(args) < 2 {
		return false
	}
	switch args[1] {
	case "mcp":
		bridge.RunMCP()
		return true
	case "help", "-h", "--help",
		"notify", "list", "list-terminals", "focus", "split",
		"jump-unread", "unread", "create", "write":
		os.Exit(qtcli.Run(args[1:]))
	}
	return false
}
