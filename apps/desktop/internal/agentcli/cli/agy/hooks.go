package agy

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strconv"

	"qterm/internal/agentcli/core"
)

// agy reads hooks only from ~/.gemini/config/hooks.json (a plugin's own
// hooks.json is ignored, and there is no per-launch flag). That file is
// shared with the Antigravity app and the user's own hooks, so Qterm keeps its
// handlers under its own key and leaves every other entry as it was. Each
// command is guarded by hook.sh: it relays only inside a Qterm session and
// otherwise just answers the way agy expects.

const (
	hooksKey = "qterm-bridge"
	// agy's own default is 30s; ours returns at once.
	hookTimeoutSec = 10
)

var (
	flatHookEvents = []string{"SessionStart", "PreInvocation", "PostInvocation", "Stop"}
	// PreToolUse is left out so a hook can never stand in agy's permission check.
	toolHookEvents = []string{"PostToolUse"}
)

// hookScript answers agy's hook contract and relays inside Qterm sessions.
// Stop answers with an empty decision so agy stops as it would have; every
// other event gets {}.
const hookScript = `#!/bin/sh
# Qterm hook for the Antigravity CLI. Called as hook.sh <Event> with the
# hook's JSON on stdin; relays only inside a Qterm session.
event="$1"
relay="$(dirname "$0")/relay.sh"
if [ -n "${QTERM_SESSION_ID-}" ] && [ -r "$relay" ]; then
  /bin/bash "$relay" agy "$event" >/dev/null 2>&1
else
  cat >/dev/null
fi
case "$event" in
  PreToolUse) ;;
  Stop) printf '{"decision":""}' ;;
  *) printf '{}' ;;
esac
exit 0
`

func geminiConfigDir() string {
	return filepath.Join(core.UserHomeDir(), ".gemini", "config")
}

func agyHooksFile() string {
	return filepath.Join(geminiConfigDir(), "hooks.json")
}

func hookScriptPath() string {
	return filepath.Join(pluginRoot(), "scripts", "hook.sh")
}

// hookCommand runs hook.sh, or with Qterm moved or gone still answers. The
// shell is the program itself: agy's ACP server splits a hook's command into
// argv rather than handing it to a shell.
func hookCommand(script, event string) string {
	fallback := `printf '{}'`
	switch event {
	case "PreToolUse":
		fallback = ":"
	case "Stop":
		fallback = `printf '{"decision":""}'`
	}
	q := core.ShellQuote(script)
	body := "[ -r " + q + " ] && exec /bin/sh " + q + " " + event + "; cat >/dev/null; " + fallback
	return "/bin/sh -c " + core.ShellQuote(body)
}

// hooksEntry is Qterm's value under hooksKey.
func hooksEntry(script string) map[string]any {
	handler := func(event string) map[string]any {
		return map[string]any{"type": "command", "command": hookCommand(script, event), "timeout": hookTimeoutSec}
	}
	out := map[string]any{}
	for _, ev := range flatHookEvents {
		out[ev] = []any{handler(ev)}
	}
	for _, ev := range toolHookEvents {
		out[ev] = []any{map[string]any{"matcher": "*", "hooks": []any{handler(ev)}}}
	}
	return out
}

// mergeHooks puts Qterm's entry into a hooks.json document. It reports false
// when the file isn't a JSON object (never written over) or nothing changed.
func mergeHooks(raw []byte, entry map[string]any) ([]byte, bool) {
	root := map[string]any{}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &root); err != nil || root == nil {
			return nil, false
		}
	}
	want := normalizeJSON(entry)
	if reflect.DeepEqual(root[hooksKey], want) {
		return nil, false
	}
	root[hooksKey] = want
	out, err := json.MarshalIndent(root, "", "  ")
	if err != nil {
		return nil, false
	}
	return append(out, '\n'), true
}

// dropHooks removes Qterm's entry; false when there was none.
func dropHooks(raw []byte) ([]byte, bool) {
	root := map[string]any{}
	if len(raw) == 0 || json.Unmarshal(raw, &root) != nil || root == nil {
		return nil, false
	}
	if _, ok := root[hooksKey]; !ok {
		return nil, false
	}
	delete(root, hooksKey)
	out, err := json.MarshalIndent(root, "", "  ")
	if err != nil {
		return nil, false
	}
	return append(out, '\n'), true
}

// normalizeJSON round-trips v so it compares equal to what was read from disk.
func normalizeJSON(v any) any {
	b, err := json.Marshal(v)
	if err != nil {
		return v
	}
	var out any
	_ = json.Unmarshal(b, &out)
	return out
}

// registerHooks writes hook.sh and registers it in agy's hooks.json.
func registerHooks() error {
	script := hookScriptPath()
	if err := os.MkdirAll(filepath.Dir(script), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(script, []byte(hookScript), 0o755); err != nil {
		return err
	}
	if err := os.MkdirAll(geminiConfigDir(), 0o755); err != nil {
		return err
	}
	path := agyHooksFile()
	raw, err := os.ReadFile(path)
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	next, changed := mergeHooks(raw, hooksEntry(script))
	if !changed {
		return nil
	}
	return writeAtomic(path, next)
}

// unregisterHooks removes Qterm's entry, leaving the rest of the file.
func unregisterHooks() error {
	path := agyHooksFile()
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	next, changed := dropHooks(raw)
	if !changed {
		return nil
	}
	return writeAtomic(path, next)
}

func writeAtomic(path string, data []byte) error {
	tmp := path + ".qterm." + strconv.Itoa(os.Getpid()) + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	if err := os.Rename(tmp, path); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return nil
}

// EnsureHooks re-registers the hooks for a connected agy (after an update,
// or when the user's hooks.json was rewritten without them).
func (adapter) EnsureHooks() error {
	if !pluginInstalled() {
		return nil
	}
	return registerHooks()
}
