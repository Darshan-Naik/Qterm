package core

import (
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/fsx"
)

// InstructionTaker is an adapter whose terminal command takes the user's
// standing instructions, alongside what the CLI tells its agent itself.
type InstructionTaker interface {
	// InstructionOption is what goes on the command line right before the
	// text ("" when it takes none after all), and the text as the CLI reads it
	// there.
	InstructionOption(text string) (option, value string)
}

// TakesInstructions reports whether the agent can be told the user's
// instructions when it starts in a terminal.
func TakesInstructions(a Adapter) bool {
	t, ok := a.(InstructionTaker)
	if !ok || t == nil {
		return false
	}
	option, _ := t.InstructionOption("x")
	return option != ""
}

// InstructionArgs is what a typed launch command gets so its agent starts with
// the user's instructions, a leading space included; "" when there are none or
// the CLI has no way to take them.
//
// The command is typed into the user's shell, so the text stays in a file the
// shell reads: written out it would fill the screen, and a line that long is
// cut short by a terminal whose shell isn't reading yet. One file per agent,
// rewritten at each launch, so an edit applies from the next one.
func InstructionArgs(a Adapter, dataDir, text string) string {
	text = strings.TrimSpace(text)
	if text == "" || dataDir == "" || !TakesInstructions(a) {
		return ""
	}
	option, value := a.(InstructionTaker).InstructionOption(text)
	path := filepath.Join(Dir(dataDir), "instructions", a.ID()+".txt")
	if err := writeIfChanged(path, value); err != nil {
		println("agent instructions:", err.Error())
		return ""
	}
	return " " + option + `"$(cat ` + ShellQuote(path) + `)"`
}

// SessionPlugin is an adapter that loads Qterm's plugin (tools, hooks, skill)
// for the one session it is started for. One whose CLI can't has only the hooks
// that say what it is doing, which do nothing outside Qterm: never the tools,
// whose server every session on the computer would start. Its chats have them.
type SessionPlugin interface {
	// SessionPluginArgs go on the command line, as the shell reads them; ""
	// when the agent isn't connected.
	SessionPluginArgs() string
}

// SessionPluginArgs is what a typed launch command gets so its agent has
// Qterm's plugin, a leading space included.
func SessionPluginArgs(a Adapter) string {
	p, ok := a.(SessionPlugin)
	if !ok {
		return ""
	}
	if args := p.SessionPluginArgs(); args != "" {
		return " " + args
	}
	return ""
}

// MCPTaker is an adapter whose terminal command takes MCP servers for the one
// session, besides those in its own configuration.
type MCPTaker interface {
	MCPOption(servers []NamedMCPServer) MCPOption
}

// MCPOption is how a command line names servers. They are in a file, for the
// same reasons the instructions are.
type MCPOption struct {
	// Flag goes right before the file's path, or with Inline before what is in it.
	Flag   string
	File   string
	Inline bool
}

// TakesMCPServers reports whether the agent can be given servers when it starts
// in a terminal.
func TakesMCPServers(a Adapter) bool {
	_, ok := a.(MCPTaker)
	return ok
}

// MCPArgs is what a typed launch command gets so its agent has the servers, a
// leading space included; "" when there are none or the CLI can't take them.
func MCPArgs(a Adapter, dataDir string, servers []NamedMCPServer) string {
	taker, ok := a.(MCPTaker)
	if !ok || dataDir == "" || len(servers) == 0 {
		return ""
	}
	option := taker.MCPOption(servers)
	// Named by what is in it: sessions in other projects may get other servers,
	// and one that is starting still has its file to read.
	sum := sha256.Sum256([]byte(option.File))
	path := filepath.Join(Dir(dataDir), "mcp", a.ID()+"-"+hex.EncodeToString(sum[:6])+".txt")
	if err := writeIfChanged(path, option.File); err != nil {
		println("agent MCP servers:", err.Error())
		return ""
	}
	if option.Inline {
		return " " + option.Flag + `"$(cat ` + ShellQuote(path) + `)"`
	}
	return " " + option.Flag + ShellQuote(path)
}

// writeIfChanged replaces the file in one step, so a shell reading it never
// sees half.
func writeIfChanged(path, text string) error {
	if b, err := os.ReadFile(path); err == nil && string(b) == text {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	return fsx.WriteFileAtomic(path, []byte(text), 0o600)
}
