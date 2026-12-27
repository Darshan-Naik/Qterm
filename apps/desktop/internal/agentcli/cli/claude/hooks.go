package claude

import (
	"encoding/json"
	"os"
	"path/filepath"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/update"
)

// claudeWanted is the oldest `claude` everything here works on. What needs it:
//
//	2.1.335  the Interrupt hook: a stopped turn ends "working" at once.
const claudeWanted = "2.1.335"

const interruptHook = "Interrupt"

var hookEvents = []string{
	"SessionStart", "SessionEnd", "UserPromptSubmit", "Stop", "StopFailure",
	"Notification", "PermissionRequest", "PreToolUse", "PostToolUse", "Elicitation",
	// A call that failed or was refused sends one of these in place of PostToolUse.
	"PostToolUseFailure", "PermissionDenied",
	"SubagentStart", "SubagentStop", "PreCompact", "PostCompact",
}

// newerHookEvents are left out for an older CLI: some versions refuse a whole
// hooks file over one event they don't know.
var newerHookEvents = []string{interruptHook, "PostToolBatch"}

// readCLIVersion is a variable for tests.
var readCLIVersion = func() string {
	bin, err := core.FirstBinary("claude")
	if err != nil {
		return ""
	}
	out, err := core.RunCLI(10*time.Second, bin, "--version")
	if err != nil {
		return ""
	}
	return core.ParseCLIVersion(out)
}

func knowsNewerHooks() bool {
	version := readCLIVersion()
	return version != "" && update.Compare(version, claudeWanted) >= 0
}

func pluginHooks() map[string]any {
	events := hookEvents
	if knowsNewerHooks() {
		events = append(append([]string{}, events...), newerHookEvents...)
	}
	hooks := core.NestedCommandHooks(events, "bash", []any{
		"${CLAUDE_PLUGIN_ROOT}/hooks/relay.sh", "claude",
	}, map[string]any{
		"timeout":       5,
		"statusMessage": "Qterm",
	})
	// Stop is waited for so the prompt that may be queued behind it can't be
	// reported first.
	core.AsyncHooks(hooks, "SessionEnd", "Stop")
	return hooks
}

func hooksFile() string { return filepath.Join(pluginRoot(), "hooks", "hooks.json") }

// ReportsStops implements core.StopReporter: the hooks as installed tell a
// turn the user stopped.
func (adapter) ReportsStops() bool {
	b, err := os.ReadFile(hooksFile())
	if err != nil {
		return false
	}
	var doc struct {
		Hooks map[string]any `json:"hooks"`
	}
	if json.Unmarshal(b, &doc) != nil {
		return false
	}
	_, ok := doc.Hooks[interruptHook]
	return ok
}

// HooksOutdated implements core.HookChecker: the CLI was updated since, and
// now knows events it was connected without.
func (a adapter) HooksOutdated() bool {
	if _, err := os.Stat(hooksFile()); err != nil {
		return false
	}
	return !a.ReportsStops() && knowsNewerHooks()
}
