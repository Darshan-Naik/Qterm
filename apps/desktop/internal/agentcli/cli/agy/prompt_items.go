package agy

import "qterm/internal/agentcli/core"

// ListForPrompt reads the installed skills and plugins from disk.
func (adapter) ListForPrompt(string) []core.ToolItem {
	out := append(listGlobalSkills(), listBuiltinSkills()...)
	return append(out, listPluginsFS(map[string]*core.ToolItem{})...)
}
