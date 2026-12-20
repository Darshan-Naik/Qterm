package catalog

import (
	"fmt"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// defaultModes are the usual ACP mode ids for each app permission mode.
var defaultModes = map[string][]string{
	chat.ModeAsk:         {"default", "ask", "prompt", "manual"},
	chat.ModeAcceptEdits: {"accept-edits", "acceptEdits", "edit"},
	chat.ModeAuto:        {"auto", "autonomous"},
	chat.ModePlan:        {"plan", "architect", "read-only"},
	chat.ModeFullAccess:  {"bypassPermissions", "full-access", "yolo", "dangerously-skip-permissions"},
}

// presenceTTL keeps a PATH walk per agent off every caller; Rescan and a
// finished installer look again at once.
const presenceTTL = 15 * time.Second

var (
	registryOnce sync.Once
	registry     []core.Adapter
)

// Adapters returns one adapter per catalog spec, built once.
func Adapters() []core.Adapter {
	registryOnce.Do(func() {
		for _, s := range specs() {
			registry = append(registry, newAdapter(s))
		}
	})
	return registry
}

// Specs returns the catalog's specs, for callers that list providers.
func Specs() []Spec { return specs() }

// ForgetPresence makes the next look for every catalog CLI walk PATH again.
func ForgetPresence() {
	for _, a := range Adapters() {
		if ad, ok := a.(*adapter); ok {
			ad.mu.Lock()
			ad.lookedAt = time.Time{}
			ad.mu.Unlock()
		}
	}
}

type adapter struct {
	spec Spec
	chat core.ChatProvider

	mu       sync.Mutex
	lookedAt time.Time
	path     string
}

func newAdapter(s Spec) *adapter {
	a := &adapter{spec: s}
	switch {
	case s.ACP != nil:
		a.chat = acp.NewChat(a.acpAgent())
	case s.Chat != nil:
		a.chat = s.Chat()
	}
	return a
}

func (a *adapter) acpAgent() acp.Agent {
	spec := a.spec.ACP
	bin := spec.Bin
	fallbackBins := a.bins()
	if bin == "" {
		bin = a.spec.Bin
	} else {
		fallbackBins = []string{bin}
	}
	modes := make(map[string][]string, len(defaultModes))
	for k, v := range defaultModes {
		modes[k] = v
	}
	for k, v := range spec.Modes {
		modes[k] = v
	}
	return acp.Agent{
		Bin:  bin,
		Args: spec.Args,
		Env:  spec.Env,
		FallbackPath: func() string {
			if p, ok := core.LookPath(fallbackBins); ok {
				return p
			}
			if a.spec.FallbackPath != nil {
				return a.spec.FallbackPath()
			}
			return ""
		},
		Modes: modes,
		// Auto mode runs what only looks; anything that changes something asks.
		AutoApprove: func(toolCall map[string]any) bool {
			kind, _ := toolCall["kind"].(string)
			return acp.IsReadOnlyKind(kind)
		},
		Steers:         spec.Steers,
		HiddenCommands: spec.HiddenCommands,
	}
}

func (a *adapter) bins() []string {
	return append([]string{a.spec.Bin}, a.spec.Aliases...)
}

func (a *adapter) ID() string         { return a.spec.ID }
func (a *adapter) Name() string       { return a.spec.Name }
func (a *adapter) Binaries() []string { return a.bins() }
func (a *adapter) OptIn() bool        { return true }

// Available finds the CLI on PATH (or where its installer puts it), cached briefly.
func (a *adapter) Available() (string, bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if !a.lookedAt.IsZero() && time.Since(a.lookedAt) < presenceTTL {
		return a.path, a.path != ""
	}
	path, ok := core.LookPath(a.bins())
	if !ok && a.spec.FallbackPath != nil {
		path = a.spec.FallbackPath()
	}
	a.path, a.lookedAt = path, time.Now()
	return path, path != ""
}

// Installed is the CLI being here: there are no hooks or plugin to connect.
func (a *adapter) Installed() bool {
	_, ok := a.Available()
	return ok
}

func (a *adapter) Install(core.InstallCtx) (core.InstallResult, error) {
	if _, ok := a.Available(); !ok {
		return core.InstallResult{CLI: a.ID()}, fmt.Errorf("%s isn't installed", a.Name())
	}
	return core.InstallResult{CLI: a.ID(), Installed: true, Message: a.Name() + " is ready."}, nil
}

func (a *adapter) Uninstall(core.InstallCtx) error                        { return nil }
func (a *adapter) RelayPath() string                                      { return "" }
func (a *adapter) MapHook(map[string]any) []core.Intent                   { return nil }
func (a *adapter) ListSessions(core.SessionQuery) ([]core.Session, error) { return nil, nil }

func (a *adapter) Resume(string) (core.ResumeSpec, error) {
	return core.ResumeSpec{}, core.ErrResumeUnsupported
}

func (a *adapter) Features() core.Features {
	has := a.chat != nil
	return core.Features{Chat: has, Resume: has}
}

// Chat returns the chat provider, or nil for a terminal-only CLI.
func (a *adapter) Chat() core.ChatProvider { return a.chat }

func (a *adapter) Describe() core.Description {
	sign := a.spec.SignInCommand
	if sign == "" && a.chat != nil {
		sign = a.spec.Bin
	}
	return core.Description{
		Text: a.spec.Description, Homepage: a.spec.Homepage, Featured: a.spec.Featured,
		Icon: a.spec.Icon, SignInCommand: sign,
	}
}

func (a *adapter) CLIInstallCommand() string { return a.spec.InstallCommand }

func (a *adapter) CLIMaintenance() core.Maintenance {
	m := core.Maintenance{
		Command:    a.spec.Bin,
		NpmPackage: a.spec.NpmPackage,
		MiseTool:   a.spec.MiseTool,
	}
	if len(a.spec.Aliases) > 0 || a.spec.FallbackPath != nil {
		m.FallbackPath = func() string {
			if p, ok := core.LookPath(a.spec.Aliases); ok {
				return p
			}
			if a.spec.FallbackPath != nil {
				return a.spec.FallbackPath()
			}
			return ""
		}
	}
	return m
}

// LaunchCommand starts the terminal UI. Catalog CLIs keep no history the app
// can resume, so a resume starts fresh.
func (a *adapter) LaunchCommand(opts core.LaunchOptions) (string, error) {
	bin := a.spec.Bin
	if path, ok := a.Available(); ok {
		bin = path
	}
	parts := []string{core.ShellQuote(bin)}
	for _, arg := range a.spec.TUIArgs {
		parts = append(parts, core.ShellQuote(arg))
	}
	if extra := strings.TrimSpace(opts.ExtraArgs); extra != "" {
		parts = append(parts, extra)
	}
	return strings.Join(parts, " "), nil
}
