package codex

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"qterm/internal/agentcli/core"
)

// Keeping `codex` current. Its standalone installer keeps releases under
// CODEX_HOME (default ~/.codex) and `codex update` swaps them.

const codexLatestChannel = "https://releases.openai.com/codex/channels/latest"

var codexTagRE = regexp.MustCompile(`^rust-v(\d+\.\d+\.\d+)$`)

func (adapter) CLIMaintenance() core.Maintenance {
	return core.Maintenance{
		Command:    "codex",
		NpmPackage: "@openai/codex",
		MiseTool:   "codex",
		Native: &core.NativeUpdate{
			Args: []string{"update"},
			IsNative: func(bin, real string) bool {
				return codexStandaloneHome(real) != "" || codexStandaloneHome(bin) != ""
			},
			Env: func(bin, real string) map[string]string {
				home := codexStandaloneHome(real)
				if home == "" {
					home = codexStandaloneHome(bin)
				}
				if home == "" {
					home = codexHomeDir()
				}
				return map[string]string{"CODEX_HOME": home}
			},
			LatestURL:   func() string { return codexLatestChannel },
			ParseLatest: parseCodexLatest,
		},
	}
}

func codexHomeDir() string {
	if h := strings.TrimSpace(os.Getenv("CODEX_HOME")); h != "" {
		return h
	}
	return filepath.Join(core.UserHomeDir(), ".codex")
}

// codexStandaloneHome returns the home a standalone install lives in
// (`<home>/releases/<ver>/…`, or anything inside CODEX_HOME), else "".
func codexStandaloneHome(path string) string {
	if path == "" {
		return ""
	}
	slash := filepath.ToSlash(path)
	lower := strings.ToLower(slash)
	if i := strings.LastIndex(lower, "/releases/"); i >= 0 && strings.Contains(lower[i+len("/releases/"):], "/") {
		if i == 0 {
			return "/"
		}
		return slash[:i]
	}
	home := strings.TrimRight(strings.ToLower(filepath.ToSlash(codexHomeDir())), "/")
	if strings.HasPrefix(lower, home+"/") {
		return codexHomeDir()
	}
	return ""
}

func parseCodexLatest(body []byte) string {
	var parsed struct {
		Tag string `json:"tag_name"`
	}
	if json.Unmarshal(body, &parsed) != nil {
		return ""
	}
	m := codexTagRE.FindStringSubmatch(parsed.Tag)
	if len(m) < 2 {
		return ""
	}
	return m[1]
}
