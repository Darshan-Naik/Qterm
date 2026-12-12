package main

import (
	"qterm/internal/agentcli"
	"qterm/internal/agentusage"
)

// ListAgentUsage returns token usage and live limits per connected agent CLI.
func (a *App) ListAgentUsage() []agentusage.Report {
	if a == nil || a.store == nil {
		return nil
	}
	refs := make([]agentusage.AdapterRef, 0, 8)
	for _, info := range agentcli.ListCLIs(a.store.DataDir()) {
		if info.ID == "plain" || (!info.Installed && !info.Available) || a.isProviderDisabled(info.ID) {
			continue
		}
		refs = append(refs, agentusage.AdapterRef{
			ID:   info.ID,
			Name: info.Name,
			Path: info.Path,
		})
	}
	return agentusage.Collect(refs)
}
