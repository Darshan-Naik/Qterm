package agy

import (
	"encoding/json"
	"path/filepath"
	"regexp"
	"runtime"

	"qterm/internal/agentcli/core"
)

// Keeping `agy` current. Its installer puts the binary at ~/.local/bin/agy and
// `agy update` replaces it; the vendor publishes the newest version in a
// manifest per platform.

const (
	agyManifestBase  = "https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests"
	agyDisableUpdate = "AGY_CLI_DISABLE_AUTO_UPDATE"
)

var agyManifestVersionRE = regexp.MustCompile(`^\d+\.\d+\.\d+$`)

func (adapter) CLIMaintenance() core.Maintenance {
	return core.Maintenance{
		Command:      "agy",
		FallbackPath: agyInstallPath,
		MinVersion:   agyWanted,
		// Version probes must not trigger the CLI's own updater.
		Env: map[string]string{agyDisableUpdate: "true"},
		Native: &core.NativeUpdate{
			Args:            []string{"update"},
			IsNative:        func(_, real string) bool { return filepath.Clean(real) == agyInstallPath() },
			RequireWritable: true,
			// An explicit update runs even when the user's shell turns updates off.
			Unset:       []string{agyDisableUpdate},
			LatestURL:   agyManifestURL,
			ParseLatest: parseAgyManifest,
		},
	}
}

func agyInstallPath() string {
	return filepath.Join(core.UserHomeDir(), ".local", "bin", "agy")
}

func agyManifestURL() string {
	target := agyManifestTarget(runtime.GOOS, runtime.GOARCH)
	if target == "" {
		return ""
	}
	return agyManifestBase + "/" + target + ".json"
}

func agyManifestTarget(goos, goarch string) string {
	if goos != "darwin" && goos != "linux" {
		return ""
	}
	if goarch != "amd64" && goarch != "arm64" {
		return ""
	}
	return goos + "_" + goarch
}

func parseAgyManifest(body []byte) string {
	var parsed struct {
		Version string `json:"version"`
	}
	if json.Unmarshal(body, &parsed) != nil || !agyManifestVersionRE.MatchString(parsed.Version) {
		return ""
	}
	return parsed.Version
}
