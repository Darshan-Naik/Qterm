package plain

import (
	"fmt"
	"os"
	"runtime"

	"qterm/internal/agentcli/core"
)

// Plain terminal adapter — opens a login shell with no agent CLI.
// Useful when no coding agent is installed yet, or as a safe fallback.

const shellNotice = "No agent CLI active. This is a plain shell."

type adapter struct{}

// New returns the plain terminal adapter.
func New() core.Adapter { return adapter{} }

func (adapter) ID() string   { return "plain" }
func (adapter) Name() string { return "Plain Terminal" }
func (adapter) Binaries() []string {
	if runtime.GOOS == "windows" {
		return []string{"powershell.exe", "cmd.exe"}
	}
	shell := os.Getenv("SHELL")
	if shell == "" {
		shell = "/bin/zsh"
	}
	return []string{shell, "/bin/bash", "/bin/sh"}
}
func (a adapter) Available() (string, bool) {
	return core.LookPath(a.Binaries())
}
func (adapter) Installed() bool                      { return true }
func (adapter) RelayPath() string                    { return "" }
func (adapter) MapHook(map[string]any) []core.Intent { return nil }

func (adapter) Features() core.Features {
	return core.Features{}
}

func (a adapter) Install(core.InstallCtx) (core.InstallResult, error) {
	return core.InstallResult{
		CLI:       a.ID(),
		Installed: true,
		Message:   "Plain Terminal is ready. New sessions open your login shell.",
	}, nil
}

func (adapter) Uninstall(core.InstallCtx) error { return nil }

func (adapter) ListSessions(core.SessionQuery) ([]core.Session, error) {
	return nil, nil
}

func (adapter) Resume(string) (core.ResumeSpec, error) {
	return core.ResumeSpec{}, core.ErrResumeUnsupported
}

func (a adapter) LaunchCommand(opts core.LaunchOptions) (string, error) {
	_ = opts
	if runtime.GOOS == "windows" {
		return fmt.Sprintf(`echo %s`, shellNotice), nil
	}
	shell := os.Getenv("SHELL")
	if shell == "" {
		shell = "/bin/sh"
	}
	return fmt.Sprintf(`echo %q; exec %q`, shellNotice, shell), nil
}
