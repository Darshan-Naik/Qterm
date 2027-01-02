package agentcli

import (
	"cmp"
	"context"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/fsx"
	"qterm/internal/prompttext"
)

// Re-export core types used by the app / Wails bindings.
type (
	Adapter              = core.Adapter
	CLIInfo              = core.CLIInfo
	InstallCtx           = core.InstallCtx
	InstallResult        = core.InstallResult
	Session              = core.Session
	AgentSession         = core.Session // Wails / UI name
	SessionQuery         = core.SessionQuery
	ResumeSpec           = core.ResumeSpec
	Intent               = core.Intent
	ToolKind             = core.ToolKind
	ToolItem             = core.ToolItem
	ToolsCaps            = core.ToolsCaps
	PluginUpdate         = core.PluginUpdate
	PromptItems          = core.PromptItems
	ChatCommand          = core.ChatCommand
	Features             = core.Features
	ChatProvider         = core.ChatProvider
	RecordReader         = core.RecordReader
	ChatForker           = core.ChatForker
	ChatForkOptions      = core.ChatForkOptions
	ChatConnection       = core.ChatConnection
	ChatStartOptions     = core.ChatStartOptions
	ChatHost             = core.ChatHost
	ChatMeta             = core.ChatMeta
	ChatApproval         = core.ChatApproval
	ChatApprovalResponse = core.ChatApprovalResponse
	LaunchOptions        = core.LaunchOptions
)

const (
	ToolKindPlugin      = core.ToolKindPlugin
	ToolKindSkill       = core.ToolKindSkill
	ToolKindMarketplace = core.ToolKindMarketplace
	ToolKindMCP         = core.ToolKindMCP
	ToolKindExtension   = core.ToolKindExtension
)

const (
	IntentAnimate   = core.IntentAnimate
	IntentRename    = core.IntentRename
	IntentAutoTitle = core.IntentAutoTitle
)

func PluginVersion() string { return core.PluginVersion() }

// SkipPluginVersion reports adapters with no plugin snapshot to version.
func SkipPluginVersion(a core.Adapter) bool { return core.SkipPluginVersion(a) }

// EnsureUserPath merges login-shell / Homebrew paths into PATH for GUI launches.
func EnsureUserPath() { core.EnsureUserPath() }

// IsAdapterLabel reports whether label matches any registered adapter's ID,
// display name, or base display name (without a trailing "CLI"/"Agent"/"Code"),
// so callers avoid hardcoding vendor names.
func IsAdapterLabel(label string) bool {
	lower := strings.ToLower(strings.TrimSpace(label))
	if lower == "" {
		return false
	}
	for _, a := range All() {
		id := strings.ToLower(strings.TrimSpace(a.ID()))
		name := strings.ToLower(strings.TrimSpace(a.Name()))
		if lower == id || lower == name {
			return true
		}
		for _, suffix := range []string{" cli", " agent", " code"} {
			if base, ok := strings.CutSuffix(name, suffix); ok && lower == strings.TrimSpace(base) {
				return true
			}
		}
	}
	return false
}

// ListCLIs returns settings rows for every adapter.
func ListCLIs(dataDir string) []core.CLIInfo {
	out := make([]core.CLIInfo, 0, len(All()))
	for _, a := range All() {
		out = append(out, core.InfoOf(a))
	}
	return out
}

// SignInCommand is what signs the user in to an agent, in a terminal.
func SignInCommand(a core.Adapter) string { return core.AboutOf(a).SignInCommand }

// SignInAwayCommand is the same for a user who is at another computer.
func SignInAwayCommand(a core.Adapter) string {
	about := core.AboutOf(a)
	return cmp.Or(about.SignInAwayCommand, about.SignInCommand)
}

// InstallCommandHere installs an agent's CLI on this computer, with what that needs.
func InstallCommandHere(dataDir, id string) string {
	a, ok := Find(id)
	if !ok {
		return ""
	}
	return core.InstallCommandHere(dataDir, a)
}

// MemoryFile is the standing-notes file an agent reads in every project, ""
// when it has none.
func MemoryFile(a core.Adapter) string { return core.ExpandHome(core.AboutOf(a).MemoryFile) }

// TakesAppTools: a chat with the agent can be handed the app's own tools.
func TakesAppTools(a core.Adapter) bool { return core.AdapterFeatures(a).AppTools }

// ChatFor returns a chat provider when the adapter supports headless chat.
func ChatFor(id string) (core.ChatProvider, bool) {
	a, ok := Find(id)
	if !ok {
		return nil, false
	}
	return core.AsChatter(a)
}

// LaunchCommand returns a shell command to type into a new agent PTY.
func LaunchCommand(id string, opts core.LaunchOptions) (string, error) {
	a, ok := Find(id)
	if !ok {
		return "", fmt.Errorf("unknown agent CLI %q", id)
	}
	if l, ok := core.AsLauncher(a); ok {
		return l.LaunchCommand(opts)
	}
	return defaultLaunchCommand(a, opts)
}

// defaultLaunchCommand starts (or resumes) an agent whose adapter has no
// launch command of its own: its CLI binary, plus any extra arguments.
func defaultLaunchCommand(a core.Adapter, opts core.LaunchOptions) (string, error) {
	if opts.ResumeID != "" {
		return resumeCommand(a, opts)
	}
	bins := a.Binaries()
	if len(bins) == 0 {
		return "", fmt.Errorf("%s has no terminal launch command", a.Name())
	}
	cmd := core.ShellQuote(bins[0])
	if path, ok := a.Available(); ok {
		cmd = core.ShellQuote(path)
	}
	// Ahead of the extra arguments, so what they say wins.
	cmd += sessionArgs(a, opts)
	if extra := strings.TrimSpace(opts.ExtraArgs); extra != "" {
		cmd += " " + extra
	}
	return cmd, nil
}

// ResumeCommand is the shell command that continues opts.ResumeID in a
// terminal, with the user's standing instructions where the CLI takes them.
func ResumeCommand(id string, opts core.LaunchOptions) (string, error) {
	a, ok := Find(id)
	if !ok {
		return "", fmt.Errorf("unknown agent CLI %q", id)
	}
	return resumeCommand(a, opts)
}

func resumeCommand(a core.Adapter, opts core.LaunchOptions) (string, error) {
	spec, err := a.Resume(opts.ResumeID)
	if err != nil {
		return "", err
	}
	cmd := strings.TrimSpace(spec.Command)
	if cmd == "" {
		return "", fmt.Errorf("%s has no resume command", a.Name())
	}
	return cmd + sessionArgs(a, opts), nil
}

// sessionArgs is what the app adds to a typed command.
func sessionArgs(a core.Adapter, opts core.LaunchOptions) string {
	return core.SessionPluginArgs(a) + core.MCPArgs(a, opts.DataDir, opts.MCPServers) + core.InstructionArgs(a, opts.DataDir, opts.Instructions)
}

// GuardMissingCLI wraps a typed launch command so a missing agent CLI offers
// to install itself in the terminal instead of failing.
func GuardMissingCLI(dataDir, id, command string) string {
	a, ok := Find(id)
	if !ok || !isAgentAdapter(a) {
		return command
	}
	return core.GuardMissingCLI(dataDir, a, command)
}

// Install connects a CLI plugin.
func Install(id, dataDir, mcpCommand string) (core.InstallResult, error) {
	a, ok := Find(id)
	if !ok {
		return core.InstallResult{CLI: id}, fmt.Errorf("unknown agent CLI %q", id)
	}
	token, err := core.LoadOrCreateToken(dataDir)
	if err != nil {
		return core.InstallResult{CLI: id}, err
	}
	_ = core.WriteEndpoint(dataDir, core.DefaultPort, token)
	relay, err := writeSharedRelay(dataDir, token)
	if err != nil {
		return core.InstallResult{CLI: id}, err
	}
	return a.Install(core.InstallCtx{
		DataDir:    dataDir,
		RelayPath:  relay,
		Token:      token,
		MCPCommand: mcpCommand,
	})
}

// Uninstall disconnects a CLI plugin.
func Uninstall(id, dataDir string) error {
	a, ok := Find(id)
	if !ok {
		return fmt.Errorf("unknown agent CLI %q", id)
	}
	if err := a.Uninstall(core.InstallCtx{DataDir: dataDir}); err != nil {
		return err
	}
	still := false
	for _, other := range All() {
		if other.ID() != id && other.Installed() {
			still = true
			break
		}
	}
	if !still {
		_ = os.Remove(filepath.Join(core.ScriptsDir(dataDir), "relay.sh"))
	}
	return nil
}

// PluginSnapshotsStale reports whether a connected CLI is still loading an older
// Qterm plugin, skill, or hook snapshot than this build.
func PluginSnapshotsStale(id string) bool {
	a, ok := Find(id)
	if !ok {
		return false
	}
	type layout interface {
		PluginRoot() string
		SnapshotRoots() []string
	}
	l, ok := a.(layout)
	if !ok {
		return false
	}
	if h, ok := a.(core.HookChecker); ok && a.Installed() && h.HooksOutdated() {
		return true
	}
	return !core.SnapshotsCurrent(l.PluginRoot(), core.PublishRoots(l.SnapshotRoots()))
}

// ReportsStops: the agent's hooks say when the user stopped a turn, so nobody
// has to guess it from the keys they pressed.
func ReportsStops(id string) bool {
	a, ok := Find(id)
	if !ok {
		return false
	}
	r, ok := a.(core.StopReporter)
	return ok && r.ReportsStops()
}

// RefreshInstalledRelays rewrites hook relays for every connected CLI.
func RefreshInstalledRelays(dataDir string) {
	token, err := core.LoadOrCreateToken(dataDir)
	if err != nil {
		return
	}
	_, _ = writeSharedRelay(dataDir, token)
	for _, a := range All() {
		if !a.Installed() {
			continue
		}
		if p := a.RelayPath(); p != "" {
			_ = core.WritePluginRelay(p, dataDir, token, a.ID())
		}
		if r, ok := a.(core.HookRegistrar); ok {
			_ = r.EnsureHooks()
		}
	}
}

// ListSessions aggregates on-disk history from connected (installed) CLI adapters only.
// Disconnect a CLI in settings to hide its sessions from search.
func ListSessions(dataDir string, q core.SessionQuery) []core.Session {
	limit := core.NormalizeLimit(q.Limit)
	out := make([]core.Session, 0, limit)
	for _, a := range All() {
		if q.CLI != "" && a.ID() != q.CLI {
			continue
		}
		if !a.Installed() {
			continue
		}
		sessions, err := a.ListSessions(core.SessionQuery{Query: q.Query, Limit: limit})
		if err != nil || len(sessions) == 0 {
			continue
		}
		out = append(out, sessions...)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Score != out[j].Score {
			return out[i].Score > out[j].Score
		}
		return out[i].UpdatedAt > out[j].UpdatedAt
	})
	if len(out) > limit {
		out = out[:limit]
	}
	return readableTitles(out)
}

// readableTitles takes the ids out of titles that are a first message's words.
func readableTitles(sessions []core.Session) []core.Session {
	for i := range sessions {
		sessions[i].Title = prompttext.Readable(sessions[i].Title)
		sessions[i].Preview = prompttext.Readable(sessions[i].Preview)
	}
	return sessions
}

// DeleteHistory erases one conversation from the agent's own records.
// Adapters that keep none (or can't delete it) report false with no error.
func DeleteHistory(cliID, sessionID string) (bool, error) {
	a, ok := Find(cliID)
	if !ok || strings.TrimSpace(sessionID) == "" {
		return false, nil
	}
	d, ok := core.AsHistoryDeleter(a)
	if !ok {
		return false, nil
	}
	return d.DeleteSession(sessionID)
}

// SearchConversations finds past sessions whose whole conversation mentions
// query, across every connected agent that lists its transcripts. Newest
// first; stops early when ctx is cancelled.
func SearchConversations(ctx context.Context, query, cliID string, limit int) []core.Session {
	query = strings.TrimSpace(query)
	out := []core.Session{}
	if query == "" {
		return out
	}
	for _, a := range All() {
		if (cliID != "" && a.ID() != cliID) || !a.Installed() {
			continue
		}
		l, ok := core.AsTranscriptLister(a)
		if !ok {
			continue
		}
		files := l.TranscriptFiles()
		hits := fsx.FilesContaining(ctx, files, query)
		if ctx.Err() != nil {
			return []core.Session{}
		}
		for _, path := range files {
			if !hits[path] {
				continue
			}
			if s, ok := l.TranscriptSession(path); ok {
				s.Match = "conversation"
				out = append(out, s)
			}
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].UpdatedAt > out[j].UpdatedAt })
	if limit = core.NormalizeLimit(limit); len(out) > limit {
		out = out[:limit]
	}
	return readableTitles(out)
}

// ConversationsWithAll finds one agent's conversations held in cwd whose
// record has every one of the given texts, oldest first.
func ConversationsWithAll(ctx context.Context, cliID, cwd string, texts []string) []core.Session {
	a, ok := Find(cliID)
	if !ok || len(texts) == 0 {
		return nil
	}
	l, ok := core.AsTranscriptLister(a)
	if !ok {
		return nil
	}
	files := l.TranscriptFiles()
	for _, text := range texts {
		hits := fsx.FilesContaining(ctx, files, text)
		if ctx.Err() != nil {
			return nil
		}
		files = slices.DeleteFunc(files, func(path string) bool { return !hits[path] })
	}
	var out []core.Session
	for _, path := range files {
		if s, ok := l.TranscriptSession(path); ok && samePath(s.Cwd, cwd) {
			out = append(out, s)
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].UpdatedAt < out[j].UpdatedAt })
	return out
}

func samePath(a, b string) bool {
	real := func(p string) string {
		if r, err := filepath.EvalSymlinks(p); err == nil {
			return r
		}
		return filepath.Clean(p)
	}
	return a != "" && b != "" && real(a) == real(b)
}

// TranscriptPath is the file holding a conversation, or "" when the adapter
// has none to read.
func TranscriptPath(cliID, cwd, sessionID string) string {
	a, ok := Find(cliID)
	if !ok || strings.TrimSpace(sessionID) == "" {
		return ""
	}
	l, ok := core.AsTranscriptLocator(a)
	if !ok {
		return ""
	}
	return l.TranscriptPath(cwd, sessionID)
}

// CanRenameHistory reports whether an agent's conversations can be named from
// outside it.
func CanRenameHistory(cliID string) bool {
	a, ok := Find(cliID)
	if !ok {
		return false
	}
	_, ok = core.AsSessionRenamer(a)
	return ok
}

// RenameHistory names a conversation in the agent's own records.
func RenameHistory(cliID, cwd, sessionID, name string) error {
	a, ok := Find(cliID)
	if !ok {
		return fmt.Errorf("unknown agent CLI %q", cliID)
	}
	r, ok := core.AsSessionRenamer(a)
	if !ok {
		return fmt.Errorf("this agent can’t rename its conversations")
	}
	return r.RenameSession(cwd, sessionID, name)
}

// CanRelocateHistory reports whether an agent's conversations can be moved to
// another folder.
func CanRelocateHistory(cliID string) bool {
	a, ok := Find(cliID)
	if !ok {
		return false
	}
	_, ok = core.AsHistoryRelocator(a)
	return ok
}

// RelocateHistory files a conversation under another folder.
func RelocateHistory(cliID, fromCwd, toCwd, sessionID string) error {
	a, ok := Find(cliID)
	if !ok {
		return fmt.Errorf("unknown agent CLI %q", cliID)
	}
	r, ok := core.AsHistoryRelocator(a)
	if !ok {
		return fmt.Errorf("this agent can’t move its conversations")
	}
	return r.RelocateSession(fromCwd, toCwd, sessionID)
}

// ChatResumesAnywhere reports whether an agent's chat picks a conversation up in
// any folder, with nothing to move first.
func ChatResumesAnywhere(cliID string) bool {
	provider, ok := ChatFor(cliID)
	if !ok {
		return false
	}
	r, ok := provider.(core.ChatResumesAnywhere)
	return ok && r.ResumesAnywhere()
}

// Resume asks the CLI adapter for the shell command to continue a session.
func Resume(cliID, sessionID string) (core.ResumeSpec, error) {
	a, ok := Find(cliID)
	if !ok {
		return core.ResumeSpec{}, fmt.Errorf("unknown agent CLI %q", cliID)
	}
	if sessionID == "" {
		return core.ResumeSpec{}, fmt.Errorf("missing session id")
	}
	return a.Resume(sessionID)
}

func asTooling(id string) (core.Tooling, core.Adapter, error) {
	a, ok := Find(id)
	if !ok {
		return nil, nil, fmt.Errorf("unknown agent CLI %q", id)
	}
	t, ok := a.(core.Tooling)
	if !ok {
		return nil, a, core.ErrToolsUnsupported
	}
	return t, a, nil
}

// GetToolsCaps returns management capabilities for a CLI (empty caps if unsupported).
func GetToolsCaps(id string) (core.ToolsCaps, error) {
	t, a, err := asTooling(id)
	if err != nil {
		if err == core.ErrToolsUnsupported {
			return core.ToolsCaps{}, nil
		}
		return core.ToolsCaps{}, err
	}
	caps := t.ToolsCaps()
	if m, ok := core.AsMCPManager(a); ok {
		caps.MCPScopes = m.MCPScopes()
	}
	return caps, nil
}

// ListTools returns installed/registered tools for a connected CLI.
func ListTools(id string) ([]core.ToolItem, error) {
	t, a, err := asTooling(id)
	if err != nil {
		if err == core.ErrToolsUnsupported {
			return nil, nil
		}
		return nil, err
	}
	if !a.Installed() {
		return nil, fmt.Errorf("%s isn’t connected. Connect it in Settings first.", a.Name())
	}
	items, err := t.ListTools()
	core.FillToolPaths(items)
	return items, err
}

// ListToolsIn lists a CLI's tools plus those the given project keeps itself.
func ListToolsIn(id, projectPath string) ([]core.ToolItem, error) {
	items, err := ListTools(id)
	if err != nil {
		return items, err
	}
	a, _ := Find(id)
	own := projectTools(a, projectPath)
	core.FillToolPaths(own)
	return append(items, own...), nil
}

// projectTools lists what a project keeps for an agent: its own skills and
// MCP servers. None without a project.
func projectTools(a core.Adapter, projectPath string) []core.ToolItem {
	if strings.TrimSpace(projectPath) == "" {
		return nil
	}
	var out []core.ToolItem
	if pt, ok := a.(core.ProjectTooling); ok {
		if items, err := pt.ListProjectTools(projectPath); err == nil {
			out = items
		}
	}
	if m, ok := core.AsMCPManager(a); ok {
		out = append(out, m.ListProject(projectPath)...)
	}
	return out
}

// InstallTool installs a plugin/skill/marketplace from a source string.
func InstallTool(id string, kind core.ToolKind, source string) error {
	t, a, err := asTooling(id)
	if err != nil {
		return err
	}
	if !a.Installed() {
		return fmt.Errorf("%s isn’t connected. Connect it in Settings first.", a.Name())
	}
	if _, ok := a.Available(); !ok {
		return fmt.Errorf("%s isn’t installed.", a.Name())
	}
	source = strings.TrimSpace(source)
	if source == "" {
		return fmt.Errorf("missing install source")
	}
	caps := t.ToolsCaps()
	if !caps.Install {
		return fmt.Errorf("%s: install not supported", a.Name())
	}
	return t.InstallTool(kind, source)
}

// UninstallTool removes a plugin/skill/marketplace (not the qterm bridge).
func UninstallTool(id string, kind core.ToolKind, toolID string) error {
	t, a, err := asTooling(id)
	if err != nil {
		return err
	}
	if !a.Installed() {
		return fmt.Errorf("%s isn’t connected. Connect it in Settings first.", a.Name())
	}
	if err := core.GuardQtermSystem(toolID); err != nil {
		return err
	}
	caps := t.ToolsCaps()
	if !caps.Uninstall {
		return fmt.Errorf("%s: uninstall not supported", a.Name())
	}
	return t.UninstallTool(kind, toolID)
}

// SetToolEnabled enables or disables a tool (not the qterm bridge).
func SetToolEnabled(id string, kind core.ToolKind, toolID string, enabled bool) error {
	t, a, err := asTooling(id)
	if err != nil {
		return err
	}
	if !a.Installed() {
		return fmt.Errorf("%s isn’t connected. Connect it in Settings first.", a.Name())
	}
	if !enabled {
		if err := core.GuardQtermSystem(toolID); err != nil {
			return err
		}
	}
	caps := t.ToolsCaps()
	if !caps.Enable {
		return fmt.Errorf("%s: enable/disable not supported", a.Name())
	}
	return t.SetToolEnabled(kind, toolID, enabled)
}

// UpdateTool updates a plugin/extension/marketplace (not the qterm bridge).
// A marketplace without an id is all of them.
func UpdateTool(id string, kind core.ToolKind, toolID string) error {
	t, a, err := asTooling(id)
	if err != nil {
		return err
	}
	if !a.Installed() {
		return fmt.Errorf("%s isn’t connected. Connect it in Settings first.", a.Name())
	}
	if err := core.GuardQtermSystem(toolID); err != nil {
		return err
	}
	if toolID == "" && kind != core.ToolKindMarketplace {
		return fmt.Errorf("%s: nothing named to update", a.Name())
	}
	caps := t.ToolsCaps()
	if !caps.Update {
		return fmt.Errorf("%s: update not supported", a.Name())
	}
	return t.UpdateTool(kind, toolID)
}

func writeSharedRelay(dataDir, token string) (string, error) {
	relay := filepath.Join(core.ScriptsDir(dataDir), "relay.sh")
	if err := os.WriteFile(relay, []byte(core.RelayScriptBody(dataDir, token, "")), 0o755); err != nil {
		return "", err
	}
	return relay, nil
}
