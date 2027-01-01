package codex

import (
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// Chat over `codex app-server`: JSON-RPC, one JSON object per line on stdio.
// A conversation is a "thread", each exchange a "turn", and everything the
// agent does inside a turn (a message, a command, a file change) an "item"
// announced when it starts and again, complete, when it ends. Approvals come
// the other way, as requests from the server answered with a decision.
//
// Shapes follow what `codex app-server generate-ts` emits. Everything is read
// loosely: the server is the user's own install, of whatever version.

func (adapter) Features() core.Features {
	return core.Features{Chat: true, Resume: true}
}

func (adapter) Chat() core.ChatProvider { return provider{} }

type provider struct{}

// ResumesAnywhere: threads are found by id, whatever folder they ran in.
func (provider) ResumesAnywhere() bool { return true }

// rpcClient is the slice of the stdio JSON-RPC client a conversation uses;
// tests stand in a fake.
type rpcClient interface {
	Request(method string, params any) (map[string]any, error)
	Notify(method string, params any)
	Respond(id any, result any)
	Reject(id any, message string)
	Close()
}

const (
	errNotInstalled  = "The agent’s command-line tool isn’t installed or isn’t on your PATH."
	errNoThread      = "The agent didn’t open a conversation."
	signInCommand    = "codex login"
	historyTimeoutMS = 20_000
)

// resolveBin finds codex on PATH (login shell, Homebrew, the nvm default),
// then in any nvm-installed Node and the npm global prefix.
func resolveBin() (string, bool) {
	if path, ok := core.LookPath([]string{"codex"}); ok {
		return path, true
	}
	home := core.UserHomeDir()
	candidates := []string{}
	if matches, _ := filepath.Glob(filepath.Join(home, ".nvm", "versions", "node", "*", "bin", "codex")); len(matches) > 0 {
		// Newest Node last in lexical order is close enough; prefer it.
		sort.Sort(sort.Reverse(sort.StringSlice(matches)))
		candidates = append(candidates, matches...)
	}
	if prefix := strings.TrimSpace(os.Getenv("npm_config_prefix")); prefix != "" {
		candidates = append(candidates, filepath.Join(prefix, "bin", "codex"))
	}
	candidates = append(candidates,
		filepath.Join(home, ".npm-global", "bin", "codex"),
		filepath.Join(home, ".local", "share", "pnpm", "codex"),
	)
	for _, c := range candidates {
		if st, err := os.Stat(c); err == nil && !st.IsDir() && st.Mode()&0o111 != 0 {
			return c, true
		}
	}
	return "", false
}

// openRPC starts one app-server for a conversation, tagged with the app
// session so the agent's own tools can find their way back.
func openRPC(bin, cwd, sessionID string, account core.EnvChange, h acp.RPCHandlers) rpcClient {
	// npm installs it as a Node script; its own bin dir holds that node.
	env := map[string]string{"PATH": filepath.Dir(bin) + string(os.PathListSeparator) + os.Getenv("PATH")}
	if sessionID != "" {
		env["QTERM_SESSION_ID"] = sessionID
	}
	return acp.OpenRPC(bin, []string{"app-server"}, cwd, account.Apply(os.Environ()), env, h)
}

// handshake opens the protocol. Asking the user a question mid-turn is
// behind experimentalApi.
func handshake(rpc rpcClient) error {
	if _, err := rpc.Request("initialize", map[string]any{
		"clientInfo":   map[string]any{"name": "qterm", "title": "Qterm", "version": core.PluginVersion()},
		"capabilities": map[string]any{"experimentalApi": true, "requestAttestation": false},
	}); err != nil {
		return err
	}
	rpc.Notify("initialized", nil)
	return nil
}

// ── Permission modes ────────────────────────────────────────────────────────
//
// Codex has two dials where the app has one: what the sandbox lets a command
// touch, and when the agent stops to ask. Each mode is a pair of them:
//
//   ask          read-only sandbox; anything that changes things asks first
//   accept-edits writes inside the project go ahead; reaching outside asks
//   auto         the same pair, its requests answered by Codex's own reviewer
//   plan         read-only and never asks, so it can look but not touch
//   full-access  no sandbox, no questions

type policy struct {
	approval string
	// reviewer is who answers when it asks. Always said: left out, some accounts
	// have their requests approved by Codex's own reviewer, whatever the mode.
	reviewer      string
	sandbox       string
	sandboxPolicy map[string]any
}

func readOnlyPolicy() map[string]any {
	return map[string]any{"type": "readOnly", "networkAccess": false}
}

func workspaceWritePolicy() map[string]any {
	return map[string]any{
		"type":                "workspaceWrite",
		"writableRoots":       []any{},
		"networkAccess":       false,
		"excludeTmpdirEnvVar": false,
		"excludeSlashTmp":     false,
	}
}

const (
	userReviews = "user"
	autoReviews = "auto_review"
)

func policyFor(mode string) policy {
	switch mode = chat.NormalizePermissionMode(mode); mode {
	case chat.ModeAcceptEdits, chat.ModeAuto:
		reviewer := userReviews
		if mode == chat.ModeAuto {
			reviewer = autoReviews
		}
		return policy{approval: "on-request", reviewer: reviewer, sandbox: "workspace-write", sandboxPolicy: workspaceWritePolicy()}
	case chat.ModePlan:
		return policy{approval: "never", reviewer: userReviews, sandbox: "read-only", sandboxPolicy: readOnlyPolicy()}
	case chat.ModeFullAccess:
		return policy{approval: "never", reviewer: userReviews, sandbox: "danger-full-access", sandboxPolicy: map[string]any{"type": "dangerFullAccess"}}
	default:
		return policy{approval: "on-request", reviewer: userReviews, sandbox: "read-only", sandboxPolicy: readOnlyPolicy()}
	}
}

// mcpConfig turns the app's MCP server entries (name/command/args, env as
// name/value pairs) into the thread's `mcp_servers` config override, so they
// apply to this conversation only.
func mcpConfig(servers []map[string]any) map[string]any {
	out := map[string]any{}
	for _, s := range servers {
		name := strings.TrimSpace(asString(s["name"]))
		command := asString(s["command"])
		if name == "" || command == "" {
			continue
		}
		args := []string{}
		switch a := s["args"].(type) {
		case []any:
			for _, v := range a {
				args = append(args, fmt.Sprint(v))
			}
		case []string:
			args = append(args, a...)
		}
		entry := map[string]any{"command": command, "args": args}
		env := map[string]string{}
		switch e := s["env"].(type) {
		case []any:
			for _, v := range e {
				pair := asRecord(v)
				if k := asString(pair["name"]); k != "" {
					env[k] = fmt.Sprint(pair["value"])
				}
			}
		case map[string]any:
			for k, v := range e {
				env[k] = fmt.Sprint(v)
			}
		case map[string]string:
			for k, v := range e {
				env[k] = v
			}
		}
		if len(env) > 0 {
			entry["env"] = env
		}
		out[name] = entry
	}
	return out
}

// policyForOpts is policyFor, held to a read-only sandbox when the chat
// started read-only (whatever mode it runs in, it may not write).
func policyForOpts(mode string, readOnly bool) policy {
	p := policyFor(mode)
	if readOnly {
		p.sandbox = "read-only"
		p.sandboxPolicy = readOnlyPolicy()
	}
	return p
}

// threadParams are the settings a thread opens (or reopens) with.
func threadParams(opts core.ChatStartOptions) map[string]any {
	p := policyForOpts(opts.PermissionMode, opts.ReadOnly)
	params := map[string]any{
		"cwd":               opts.Cwd,
		"approvalPolicy":    p.approval,
		"approvalsReviewer": p.reviewer,
		"sandbox":           p.sandbox,
	}
	if opts.ResumeID != "" {
		params["threadId"] = opts.ResumeID
	}
	if opts.Model != "" {
		params["model"] = opts.Model
	}
	if s := strings.TrimSpace(opts.Instructions); s != "" {
		params["developerInstructions"] = s
	}
	config := map[string]any{}
	if servers := mcpConfig(opts.MCPServers); len(servers) > 0 {
		config["mcp_servers"] = servers
	}
	if opts.Effort != "" {
		config["model_reasoning_effort"] = opts.Effort
	}
	if len(config) > 0 {
		params["config"] = config
	}
	return params
}

// ── Loose JSON readers ──────────────────────────────────────────────────────

func asRecord(v any) map[string]any {
	if m, ok := v.(map[string]any); ok && m != nil {
		return m
	}
	return map[string]any{}
}

func asString(v any) string {
	s, _ := v.(string)
	return s
}

func asArray(v any) []any {
	a, _ := v.([]any)
	return a
}

func asNumber(v any) (float64, bool) {
	switch n := v.(type) {
	case float64:
		return n, true
	case int:
		return float64(n), true
	case int64:
		return float64(n), true
	default:
		return 0, false
	}
}
