package core

import (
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
