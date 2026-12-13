package main

import (
	"qterm/internal/agentcli"
	"qterm/internal/agentusage"
)

func (a *App) usageAdapterRefs() []agentusage.AdapterRef {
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
	return refs
}

// ListAgentUsage returns token usage and live limits per connected agent CLI,
// using cached transcript scans and fresh live-limit snapshots.
func (a *App) ListAgentUsage() []agentusage.Report {
	refs := a.usageAdapterRefs()
	if len(refs) == 0 {
		return nil
	}
	return agentusage.Collect(refs)
}

// RefreshAgentUsage forces fresh live-limit probes while reusing unchanged
// transcript file-cache entries.
func (a *App) RefreshAgentUsage() []agentusage.Report {
	refs := a.usageAdapterRefs()
	if len(refs) == 0 {
		return nil
	}
	return agentusage.CollectFresh(refs)
}
