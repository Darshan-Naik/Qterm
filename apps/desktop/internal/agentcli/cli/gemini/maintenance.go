package gemini

import "qterm/internal/agentcli/core"

// Gemini CLI ships on npm only; the package manager that installed it updates it.
func (adapter) CLIMaintenance() core.Maintenance {
	return core.Maintenance{Command: "gemini", NpmPackage: "@google/gemini-cli"}
}
