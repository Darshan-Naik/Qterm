package claude

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"qterm/internal/agentcli/core"
	"qterm/internal/jsonc"
)

// Keeping `claude` current. Its own installer puts versions under
// ~/.local/share/claude/versions and links ~/.local/bin/claude to one;
// `claude update` replaces it in place. Installs from a package manager are
// updated by that manager instead (see internal/agentupdate).

const (
	claudeReleasesBase  = "https://downloads.claude.ai/claude-code-releases"
	claudeManagedConfig = "/Library/Application Support/ClaudeCode/managed-settings.json"
)

func (adapter) CLIMaintenance() core.Maintenance {
	return core.Maintenance{
		Command: "claude",
		FallbackPath: func() string {
			return filepath.Join(core.UserHomeDir(), ".local", "bin", "claude")
		},
		NpmPackage:    "@anthropic-ai/claude-code",
		MiseTool:      "claude",
		MinVersion:    claudeWanted,
		AutoUpdateOff: claudeAutoUpdateOff,
		Native: &core.NativeUpdate{
			Args:     []string{"update"},
			IsNative: isClaudeNative,
			LatestURL: func() string {
				return claudeReleasesBase + "/" + readClaudeChannel()
			},
			ParseLatest: parseClaudeLatest,
		},
		Channel: &core.ReleaseChannel{Get: readClaudeChannel, Set: writeClaudeChannel},
		Casks:   map[string]string{core.ChannelStable: "claude-code", core.ChannelLatest: "claude-code@latest"},
	}
}

// isClaudeNative: a plain wrapper at ~/.local/bin/claude that doesn't resolve
// into the installer's versions folder isn't proven native.
func isClaudeNative(_, realPath string) bool {
	p := strings.ToLower(filepath.ToSlash(realPath))
	return strings.Contains(p, "/.local/share/claude/") || strings.Contains(p, "/claude/versions/")
}

func parseClaudeLatest(body []byte) string {
	v := strings.TrimSpace(string(body))
	if core.ParseCLIVersion(v) != v || strings.Count(v, ".") < 2 {
		return ""
	}
	return v
}

func truthyFlag(v any) bool {
	switch t := v.(type) {
	case string:
		return t != "" && t != "0" && t != "false"
	case bool:
		return t
	}
	return false
}

// claudeAutoUpdateOff is the CLI's own switch, from the environment or its
// settings. Someone who pinned their version there meant it.
func claudeAutoUpdateOff() bool {
	if truthyFlag(os.Getenv("DISABLE_AUTOUPDATER")) {
		return true
	}
	var s struct {
		Env map[string]any `json:"env"`
	}
	b, err := os.ReadFile(settingsJSON())
	if err != nil || jsonc.Unmarshal(b, &s) != nil {
		return false
	}
	return truthyFlag(s.Env["DISABLE_AUTOUPDATER"])
}

// readClaudeChannel follows the user's settings, then a managed policy file
// on top, the way the CLI does. Unset means latest.
func readClaudeChannel() string {
	paths := []string{settingsJSON()}
	if runtime.GOOS == "darwin" {
		paths = append(paths, claudeManagedConfig)
	}
	channel := core.ChannelLatest
	for _, p := range paths {
		var s struct {
			Channel string `json:"autoUpdatesChannel"`
		}
		b, err := os.ReadFile(p)
		if err != nil || jsonc.Unmarshal(b, &s) != nil {
			continue
		}
		if s.Channel == core.ChannelStable || s.Channel == core.ChannelLatest {
			channel = s.Channel
		}
	}
	return channel
}

func writeClaudeChannel(channel string) error {
	if channel != core.ChannelStable && channel != core.ChannelLatest {
		return errors.New("unknown release channel")
	}
	path := settingsJSON()
	root := map[string]any{}
	if b, err := os.ReadFile(path); err == nil && len(strings.TrimSpace(string(b))) > 0 {
		if jsonc.Unmarshal(b, &root) != nil {
			return errors.New("the agent's settings file couldn't be read, so it was left as it is")
		}
	} else if err != nil && !os.IsNotExist(err) {
		return err
	}
	root["autoUpdatesChannel"] = channel
	return core.SaveUserJSON(path, root)
}
