package core

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// PluginName is the on-disk plugin / extension folder name.
const PluginName = "qterm"

// Version is bumped when plugin artifacts change (hooks, MCP, skills, relay).
// After an app update, connected CLIs still on an older version are reinstalled
// so their Qterm skills, hooks, and MCP match this build. Bump this when those
// artifacts change, and update TestPluginVersionBumped with the new value.
const Version = "1.4.6"

// EnvRun names the run of the app an agent was started in. What it inherits
// tells a hook that comes late, from an agent the last run left, from this
// one's.
const EnvRun = "QTERM_RUN"

// PluginVersion is the qterm plugin package version shipped with this app build.
func PluginVersion() string { return Version }

// UserHomeDir returns the current user's home directory (empty on error).
func UserHomeDir() string {
	home, _ := os.UserHomeDir()
	return home
}

// RelayScriptBody is the shared hook relay used by plugins and the legacy shared script.
// It only posts when QTERM_SESSION_ID is set (injected into Qterm PTYs). Outside Qterm
// the same global CLI hooks fire but no-op — cmux CMUX_SURFACE_ID pattern.
//
// The agent waits for the script, before and after every tool it runs, so the
// post itself goes on in the background, in a process group of its own that
// outlives the hook. Only a session's end is posted before returning: nothing
// started then is sure to live. The body goes over a pipe, as a tool's output
// can be more than an argument may hold.
//
// Usage: relay.sh <source> [event]
// The optional event goes along as a header: the bridge fills it in when the
// CLI's payload leaves it out.
func RelayScriptBody(dataDir, token, sourceDefault string) string {
	if sourceDefault == "" {
		sourceDefault = "unknown"
	}
	return fmt.Sprintf(`#!/bin/bash
# %s — plugin hook relay (Qterm panes only)
SOURCE="${1:-%s}"
EVENT="${2:-}"
# Always emit JSON for CLIs that require stdout on hook completion.
emit_ok() { echo '{}'; }
# Outside Qterm: CLI plugins stay installed globally but must not talk to the bridge.
if [[ -z "${QTERM_SESSION_ID:-}" ]]; then
  emit_ok
  exit 0
fi
BRIDGE=%q
TOKEN=%q
BASE="http://127.0.0.1:%d"
# Plain sed: nothing but what every Mac has, or the agent's status would hang on
# the user having installed something.
endpoint() { sed -n 's/.*"'"$1"'"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$BRIDGE" 2>/dev/null | head -n 1; }
if [[ -f "$BRIDGE" ]]; then
  BASE_NOW=$(endpoint url); TOKEN_NOW=$(endpoint token)
  BASE="${BASE_NOW:-$BASE}"; TOKEN="${TOKEN_NOW:-$TOKEN}"
fi
BODY=$(cat)
HDRS=(-H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -H "X-Qterm-Hook: %s")
HDRS+=(-H "X-Qterm-Terminal-Id: $QTERM_SESSION_ID" -H "X-Qterm-Run: ${QTERM_RUN:-}")
if [[ -n "${QTERM_PROJECT_ID:-}" ]]; then
  HDRS+=(-H "X-Qterm-Project-Id: $QTERM_PROJECT_ID")
fi
if [[ -n "$EVENT" ]]; then
  HDRS+=(-H "X-Qterm-Event: $EVENT")
fi
post() {
  printf '%%s' "$BODY" | curl -sS -m 3 -X POST "$BASE/v1/hooks/$SOURCE" "${HDRS[@]}" --data-binary @- >/dev/null 2>&1 || true
}
case "$EVENT$BODY" in
  *SessionEnd*|*sessionEnd*|*session_end*) post ;;
  *) set -m; post </dev/null >/dev/null 2>&1 & ;;
esac
emit_ok
exit 0
`, HookMarker, sourceDefault, EndpointPath(dataDir), token, DefaultPort, HookMarker)
}

// WritePluginRelay writes a stdin→bridge hook script. sourceDefault is used when argv[1] is empty.
func WritePluginRelay(path, dataDir, token, sourceDefault string) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, []byte(RelayScriptBody(dataDir, token, sourceDefault)), 0o755)
}

// QtermSkillMarkdown is the shared qterm-terminal skill shipped with this build.
func QtermSkillMarkdown() string {
	return strings.Join([]string{
		"---",
		"name: qterm-terminal",
		"description: Control Qterm terminals via MCP or the q-term CLI. Use get_terminal_id, rename_terminal, create_terminal, split_terminal, write_terminal, notify_user, jump_unread, open_in_ide.",
		"allowed-tools: mcp__plugin_qterm_qterm mcp__plugin_qterm_qterm__* mcp__qterm mcp__qterm__*",
		"---",
		"",
		"# Qterm terminal control",
		"",
		"## Scope",
		"",
		"Only use these tools when this agent is running inside a Qterm terminal pane.",
		"Outside Qterm, tools refuse and hooks no-op.",
		"",
		"## Identity (important)",
		"",
		"1. Call get_terminal_id once at the start of a task that touches Qterm.",
		"2. It returns {\"id\":\"...\",\"name\":\"...\",\"projectId\":\"...\",\"cwd\":\"...\"}.",
		"3. Pass that id as terminalId (or id) on rename_terminal / create_terminal / focus_terminal.",
		"4. Never assume the focused UI tab is your terminal.",
		"",
		"## Rename (keep the tab in sync)",
		"",
		"When you name or rename this session from the first user prompt or task context,",
		"also call rename_terminal with that same short name so the Qterm tab matches.",
		"Qterm already auto-names once from the first user prompt. Only rename if the user asks or /rename.",
		"rename_terminal always works for agents (even if the user renamed earlier).",
		"Call rename_terminal with {\"name\":\"<new name>\", \"id\":\"<id from get_terminal_id>\"}.",
		"Do not use printf/OSC title hacks.",
		"",
		"## Create terminal in this project",
		"",
		"Call create_terminal with {\"name\":\"...\",\"command\":\"...\"} and omit projectId to inherit this agent's project,",
		"or pass projectId from list_projects / get_terminal_id.",
		"",
		"## Split / write / notify",
		"",
		"split_terminal: {\"direction\":\"right\"|\"down\"} splits THIS pane (or pass id). A new shell opens beside it.",
		"write_terminal: {\"terminalId\":\"...\",\"data\":\"...\",\"submit\":true} types into a terminal. Prefer this over OSC title hacks.",
		"notify_user: {\"title\":\"...\",\"body\":\"...\"} when the human must look at Qterm (permission, question, done).",
		"jump_unread: focus the most recent needs-attention pane.",
		"Shell hooks can also run: q-term notify \"message\" and q-term jump-unread.",
		"open_in_ide: omit path to open this terminal's folder.",
		"",
		"Other tools: list_terminals, list_unread, list_projects, focus_terminal, update_settings (the theme and every other setting).",
		"",
	}, "\n")
}

// WriteQtermSkill writes the shared qterm-terminal SKILL.md under dir.
func WriteQtermSkill(dir string) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, "SKILL.md"), []byte(QtermSkillMarkdown()), 0o644)
}

// QtermMCPServer returns the shared MCP server entry for plugin manifests.
func QtermMCPServer(mcpCommand, dataDir, token string) map[string]any {
	if mcpCommand == "" {
		mcpCommand = os.Args[0]
	}
	return map[string]any{
		"command": mcpCommand,
		"args":    []any{"mcp"},
		"env": map[string]any{
			"QTERM_BRIDGE_URL":   fmt.Sprintf("http://127.0.0.1:%d", DefaultPort),
			"QTERM_BRIDGE_TOKEN": token,
			"QTERM_DATA_DIR":     dataDir,
		},
	}
}

// AsyncHooks has the agent go on without waiting for its hooks, for a CLI that
// can: every event in hooks but those named, whose order or arrival counts on
// being waited for.
func AsyncHooks(hooks map[string]any, waitFor ...string) {
	for event, groups := range hooks {
		if slices.Contains(waitFor, event) {
			continue
		}
		for _, group := range groups.([]any) {
			for _, hook := range group.(map[string]any)["hooks"].([]any) {
				hook.(map[string]any)["async"] = true
			}
		}
	}
}

// NestedCommandHooks builds Claude/Gemini-style nested command hook groups.
func NestedCommandHooks(events []string, command string, args []any, opts map[string]any) map[string]any {
	hooks := map[string]any{}
	for _, event := range events {
		inner := map[string]any{
			"type":    "command",
			"command": command,
		}
		if len(args) > 0 {
			inner["args"] = args
		}
		for k, v := range opts {
			inner[k] = v
		}
		// SessionEnd often has a short timeout ceiling on agent CLIs.
		if event == "SessionEnd" || event == "sessionEnd" {
			if t, ok := inner["timeout"].(int); ok && t >= 1000 {
				inner["timeout"] = 3000
			} else {
				inner["timeout"] = 3
			}
		}
		hooks[event] = []any{
			map[string]any{"hooks": []any{inner}},
		}
	}
	return hooks
}
