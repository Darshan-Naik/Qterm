package codex

import "qterm/internal/agentcli/core"

// ListForPrompt reads the installed skills and plugins from disk.
func (adapter) ListForPrompt(string) []core.ToolItem {
	return append(listSkills(), listPluginsFS()...)
}
