package agy

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
)

// Chat over the CLI's ACP server (`agy acp`).

const (
	agyWanted = "1.5.5"
	// Plain `agy` while signed out offers a Google Cloud project (Gemini Enterprise);
	// once signed in it stays open, so the status check confirms sign-in succeeded.
	agySignInCommand = "sh -c 'agy; agy login --status'"
)

var agyVersionRE = regexp.MustCompile(`(\d+\.\d+\.\d+)`)

func (adapter) Features() core.Features {
	return core.Features{Chat: true, Resume: true}
}

// SignInCommand returns the shell command used to authenticate the CLI.
func (adapter) SignInCommand() string {
	return agySignInCommand
}

func (adapter) Chat() core.ChatProvider {
	return acp.NewChat(acp.Agent{
		Bin:  "agy",
		Args: []string{"acp"},
		Env:  map[string]string{"AGY_CLI_DISABLE_AUTO_UPDATE": "true"},
		FallbackPath: func() string {
			path := filepath.Join(core.UserHomeDir(), ".local", "bin", "agy")
			if st, err := os.Stat(path); err == nil && !st.IsDir() {
				return path
			}
			return ""
		},
		Modes: map[string][]string{
			chat.ModeAsk:         {"default"},
			chat.ModeAcceptEdits: {"accept-edits"},
			chat.ModeAuto:        {"auto"},
			chat.ModePlan:        {"plan"},
			chat.ModeFullAccess:  {},
		},
		AutoApprove: func(raw map[string]any) bool {
			kind, _ := raw["kind"].(string)
			if acp.IsReadOnlyKind(kind) {
				return true
			}
			// Sandboxed commands stay inside the terminal sandbox; only commands
			// requesting to leave the sandbox need approval.
			if kind == "execute" {
				return asMap(raw["rawInput"])["BypassSandbox"] != true
			}
			return false
		},
		// Some accounts get no `auto` mode from the CLI; without it, the rest
		// gets the app's own review, which asks only for what's risky.
		AutoReview: true,
		UnsupportedVersion: func(version string) string {
			installed := parseAgyVersion(version)
			if installed == "" || !agyFallsShort(installed) {
				return ""
			}
			return "This agent CLI " + installed + " is older than chat needs (" + agyWanted + "). Update it, then try again."
		},
		InstructionsMeta: func(capabilities map[string]any, instructions string) map[string]any {
			meta := asMap(capabilities["_meta"])
			agyMeta := asMap(meta["antigravity"])
			sys := asMap(agyMeta["systemPrompt"])
			if sys["append"] == true {
				return map[string]any{
					"antigravity": map[string]any{
						"systemPrompt": map[string]any{"append": instructions},
					},
				}
			}
			return nil
		},
		IsQuestion: func(toolCallID string) bool {
			return strings.HasPrefix(toolCallID, "interaction_")
		},
		Steers:         true,
		HiddenCommands: []string{"logout"},
		// Its sub-agents run as conversations of their own (see subagents.go).
		Subagents: agySubagents{brainDir: agyBrainDir},
	})
}

func (a adapter) LaunchCommand(opts core.LaunchOptions) (string, error) {
	bin := "agy"
	if path, ok := a.Available(); ok {
		bin = path
	}
	cmd := shellQuote(bin)
	if opts.ResumeID != "" {
		cmd += " --conversation " + shellQuote(opts.ResumeID)
	}
	if extra := strings.TrimSpace(opts.ExtraArgs); extra != "" {
		cmd += " " + extra
	}
	return cmd, nil
}

func parseAgyVersion(text string) string {
	m := agyVersionRE.FindStringSubmatch(text)
	if len(m) < 2 {
		return ""
	}
	return m[1]
}

// agyFallsShort is true when installed is older than agyWanted.
func agyFallsShort(installed string) bool {
	return compareSemver(installed, agyWanted) < 0
}

func compareSemver(a, b string) int {
	ap := strings.Split(a, ".")
	bp := strings.Split(b, ".")
	for len(ap) < 3 {
		ap = append(ap, "0")
	}
	for len(bp) < 3 {
		bp = append(bp, "0")
	}
	for i := 0; i < 3; i++ {
		ai, bi := atoi(ap[i]), atoi(bp[i])
		if ai < bi {
			return -1
		}
		if ai > bi {
			return 1
		}
	}
	return 0
}

func atoi(s string) int {
	n := 0
	for _, c := range s {
		if c < '0' || c > '9' {
			break
		}
		n = n*10 + int(c-'0')
	}
	return n
}

func asMap(v any) map[string]any {
	m, _ := v.(map[string]any)
	if m == nil {
		return map[string]any{}
	}
	return m
}

func shellQuote(s string) string {
	if s == "" {
		return "''"
	}
	if !strings.ContainsAny(s, " \t\n'\"\\$`") {
		return s
	}
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}
