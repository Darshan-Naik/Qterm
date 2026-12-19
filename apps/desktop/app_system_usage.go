package main

import (
	"qterm/internal/appext"
	"qterm/internal/sessionlaunch"
)

// usageOwners tells the system-usage breakdown which session owns which
// process: each live pty's shell, and every session's kind and name.
func (a *App) usageOwners() appext.UsageOwners {
	out := appext.UsageOwners{PTYPids: map[int]string{}}
	if a.store != nil {
		for _, s := range a.store.Get().Sessions {
			terminal := s.Kind != sessionlaunch.KindAgent && s.AgentCLI == "" && s.AdapterID == ""
			out.Sessions = append(out.Sessions, appext.UsageSession{
				ID: s.ID, Name: s.Name, ProjectID: s.ProjectID, Terminal: terminal,
			})
		}
	}
	if a.pty != nil {
		for _, s := range a.pty.List() {
			if pid, ok := a.pty.ShellPID(s.ID); ok {
				out.PTYPids[pid] = s.ID
			}
		}
	}
	return out
}
