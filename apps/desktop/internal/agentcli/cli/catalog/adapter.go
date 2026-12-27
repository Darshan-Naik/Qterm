package catalog

import (
	"fmt"
	"maps"
	"os"
	"strings"

	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// adapter runs any agent the table describes.
type adapter struct{ spec Spec }

// Adapters returns one adapter per table entry.
func Adapters() []core.Adapter {
	out := make([]core.Adapter, len(table))
	for i, spec := range table {
		out[i] = adapter{spec: spec}
	}
	return out
}

func (a adapter) ID() string         { return a.spec.ID }
func (a adapter) Name() string       { return a.spec.Name }
func (a adapter) Binaries() []string { return a.spec.Bins }

func (a adapter) Available() (string, bool) { return a.find(a.spec.Bins) }

// find is the first of bins that is this agent, else where its installer
// leaves it.
func (a adapter) find(bins []string) (string, bool) {
	if path, ok := core.LookPath(bins); ok && a.isAgent(path) {
		return path, true
	}
	path := a.fallbackPath()
	return path, path != "" && a.isAgent(path)
}

func (a adapter) fallbackPath() string {
	if a.spec.FallbackPath == "" {
		return ""
	}
	path := core.ExpandHome(a.spec.FallbackPath)
	if st, err := os.Stat(path); err != nil || st.IsDir() || st.Mode()&0o111 == 0 {
		return ""
	}
	return path
}

// Installed: with nothing of the app's to set up in it, an agent on this
// machine is ready to use.
func (a adapter) Installed() bool {
	_, ok := a.Available()
	return ok
}

func (a adapter) Install(core.InstallCtx) (core.InstallResult, error) {
	if err := core.RequireCLI(a); err != nil {
		return core.InstallResult{CLI: a.ID()}, err
	}
	return core.InstallResult{CLI: a.ID(), Installed: true, Message: a.Name() + " is ready."}, nil
}

func (a adapter) Uninstall(core.InstallCtx) error { return nil }

func (a adapter) RelayPath() string                                      { return "" }
func (a adapter) MapHook(map[string]any) []core.Intent                   { return nil }
func (a adapter) ListSessions(core.SessionQuery) ([]core.Session, error) { return nil, nil }

func (a adapter) Resume(string) (core.ResumeSpec, error) {
	return core.ResumeSpec{}, core.ErrResumeUnsupported
}

// LaunchCommand starts the agent's terminal interface. These agents name
// their chats and their terminal sessions differently, so a chat's id isn't
// passed on.
func (a adapter) LaunchCommand(opts core.LaunchOptions) (string, error) {
	bin := a.spec.Bins[0]
	if path, ok := a.Available(); ok {
		bin = path
	}
	words := []string{core.ShellQuote(bin)}
	for _, arg := range a.spec.Args {
		words = append(words, core.ShellQuote(arg))
	}
	cmd := strings.Join(words, " ") + core.InstructionArgs(a, opts.DataDir, opts.Instructions)
	if extra := strings.TrimSpace(opts.ExtraArgs); extra != "" {
		cmd += " " + extra
	}
	return cmd, nil
}

// InstructionOption implements core.InstructionTaker, for the ones with a flag
// for it.
func (a adapter) InstructionOption(text string) (string, string) {
	if a.spec.InstructionsFlag == "" {
		return "", ""
	}
	return a.spec.InstructionsFlag + " ", text
}

func (a adapter) CLIInstallCommand() string { return a.spec.Install }

// CLIMaintenance: whatever installed the CLI updates it.
func (a adapter) CLIMaintenance() core.Maintenance {
	return core.Maintenance{
		NpmPackage: a.spec.Npm,
		// No Command: the name alone could be another tool's, which must not
		// be updated in its place.
		FallbackPath: func() string {
			path, _ := a.Available()
			return path
		},
	}
}

func (a adapter) About() core.About {
	about := core.About{
		Description: a.spec.Description,
		Homepage:    a.spec.Homepage,
		Featured:    a.spec.Featured,
		MemoryFile:  a.spec.Memory,
	}
	if a.hasChat() {
		if about.SignInCommand = a.spec.SignIn; about.SignInCommand == "" {
			about.SignInCommand = a.spec.Bins[0]
		}
	}
	return about
}

func (a adapter) Auth(env core.Env) core.Auth {
	if a.spec.CheckAuth != nil {
		return a.spec.CheckAuth(env)
	}
	return a.spec.Auth.Check(env)
}

func (a adapter) hasChat() bool { return a.spec.ACP != nil || a.spec.Chat != nil }

func (a adapter) Features() core.Features {
	return core.Features{Chat: a.hasChat(), Resume: a.hasChat()}
}

// defaultModes are the names agents give the app's permission modes, best
// first. One with no match runs in the agent's asking mode, and the app
// answers its requests to suit.
//
// Only names that mean the same wherever they are used: an agent whose modes mean
// something else says so in its own entry. "auto" is not among them. For some it
// is a careful review, for others no questions at all; unless its entry says
// which, the app does the reviewing.
var defaultModes = map[string][]string{
	chat.ModeAsk:         {"default", "ask", "prompt", "manual", "normal"},
	chat.ModeAcceptEdits: {"accept-edits", "acceptEdits", "auto-edit", "edit"},
	chat.ModePlan:        {"plan", "architect", "read-only"},
	chat.ModeFullAccess:  {"bypassPermissions", "full-access", "yolo", "dangerously-skip-permissions"},
}

func (a adapter) Chat() core.ChatProvider {
	if a.spec.Chat != nil {
		return a.spec.Chat()
	}
	if a.spec.ACP == nil {
		return nil
	}
	bins := a.spec.Bins
	if a.spec.ACP.Bin != "" {
		bins = []string{a.spec.ACP.Bin}
	}
	modes := maps.Clone(defaultModes)
	maps.Copy(modes, a.spec.ACP.Modes)
	return acp.NewChat(acp.Agent{
		Args:   a.spec.ACP.Args,
		Env:    a.spec.ACP.Env,
		EnvFor: a.spec.ACP.EnvFor,
		Find:   func() (string, bool) { return a.find(bins) },
		Modes:  modes,
		AutoApprove: func(call map[string]any) bool {
			kind, _ := call["kind"].(string)
			return acp.IsReadOnlyKind(kind)
		},
	})
}

// MCP implements core.MCPKeeper.
func (a adapter) MCP() core.MCPManager {
	if a.spec.MCP == nil {
		return nil
	}
	return *a.spec.MCP
}

func (a adapter) hasSkills() bool { return len(a.spec.Skills.GlobalDirs) > 0 }

func (a adapter) ToolsCaps() core.ToolsCaps {
	caps := core.ToolsCaps{}
	if a.hasSkills() {
		caps.List, caps.Uninstall = true, true
		caps.Kinds = append(caps.Kinds, core.ToolKindSkill)
	}
	if a.spec.MCP != nil {
		caps.List, caps.Uninstall = true, true
		caps.Kinds = append(caps.Kinds, core.ToolKindMCP)
	}
	return caps
}

func (a adapter) ListTools() ([]core.ToolItem, error) {
	items := a.spec.Skills.List()
	if a.spec.MCP != nil {
		items = append(items, a.spec.MCP.List()...)
	}
	return items, nil
}

// ListProjectTools lists a project's own skills.
func (a adapter) ListProjectTools(projectPath string) ([]core.ToolItem, error) {
	if !a.hasSkills() {
		return nil, nil
	}
	return a.spec.Skills.ListProject(projectPath), nil
}

func (a adapter) InstallTool(kind core.ToolKind, _ string) error {
	return a.unsupported("install", kind)
}

func (a adapter) UninstallTool(kind core.ToolKind, id string) error {
	if kind == core.ToolKindSkill {
		return a.spec.Skills.Delete(id)
	}
	return a.unsupported("uninstall", kind)
}

func (a adapter) SetToolEnabled(kind core.ToolKind, _ string, _ bool) error {
	return a.unsupported("switch", kind)
}

func (a adapter) UpdateTool(kind core.ToolKind, _ string) error { return a.unsupported("update", kind) }

func (a adapter) unsupported(verb string, kind core.ToolKind) error {
	return fmt.Errorf("Can’t %s a %s for %s here.", verb, kind, a.Name())
}
