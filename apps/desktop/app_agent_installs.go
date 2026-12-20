package main

import (
	"fmt"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/chat"
)

// AgentCLIInstall is one agent's own CLI: whether it is on this machine and
// the command that installs it.
type AgentCLIInstall = agentcli.CLIInstall

const (
	eventAgentInstallsChanged = "agent-installs:changed"
	// notInstalledNoticeID is the notice a chat opens on when its agent's CLI
	// is missing; it goes once the agent starts.
	notInstalledNoticeID = "start:not-installed"
	// installerPollEvery / installerPollFor bound the fallback re-check for
	// shells without command-end marks.
	installerPollEvery = 3 * time.Second
	installerPollFor   = 15 * time.Minute
)

// installerWatch tracks terminals running an agent installer (session id →
// adapter id) and chats waiting on a missing CLI (session id → adapter id).
var installerWatch = struct {
	mu        sync.Mutex
	terminals map[string]string
	chats     map[string]string
}{terminals: map[string]string{}, chats: map[string]string{}}

// AgentCLIInstalls lists every agent's CLI install state (never the plain shell).
func (a *App) AgentCLIInstalls(fresh bool) ([]AgentCLIInstall, error) {
	return agentcli.CLIInstalls(fresh), nil
}

// RunAgentCLIInstaller runs an agent's install command in a new visible
// terminal and returns its session id. Install state is checked again when
// the command finishes.
func (a *App) RunAgentCLIInstaller(adapterID string) (string, error) {
	adapterID = strings.TrimSpace(adapterID)
	row, ok := agentcli.CLIInstallFor(adapterID)
	if !ok {
		return "", fmt.Errorf("No installer for this agent.")
	}
	name := "Install agent"
	if ad, ok := agentcli.Find(adapterID); ok {
		name = "Install " + ad.Name()
	}
	dto, err := a.createShellSession("", name, "", "", false)
	if err != nil {
		return "", err
	}
	installerWatch.mu.Lock()
	installerWatch.terminals[dto.ID] = adapterID
	installerWatch.mu.Unlock()
	go func(id, command string) {
		time.Sleep(150 * time.Millisecond)
		_ = a.WriteSessionInternal(id, command+"\r")
	}(dto.ID, row.Command)
	go a.pollInstaller(dto.ID, adapterID)
	return dto.ID, nil
}

// pollInstaller re-checks while the installer terminal is open, for shells
// that don't mark when a command ends.
func (a *App) pollInstaller(sessionID, adapterID string) {
	deadline := time.Now().Add(installerPollFor)
	for time.Now().Before(deadline) {
		time.Sleep(installerPollEvery)
		installerWatch.mu.Lock()
		_, open := installerWatch.terminals[sessionID]
		installerWatch.mu.Unlock()
		if !open {
			return
		}
		if row, ok := agentcli.CLIInstallFor(adapterID); ok && row.Installed {
			a.installerFinished(sessionID)
			return
		}
	}
}

// installerFinished re-checks installs after an installer's command ends or
// its terminal closes.
func (a *App) installerFinished(sessionID string) {
	installerWatch.mu.Lock()
	_, ok := installerWatch.terminals[sessionID]
	delete(installerWatch.terminals, sessionID)
	installerWatch.mu.Unlock()
	if !ok {
		return
	}
	go a.agentInstallsChanged()
}

// agentInstallsChanged tells the UI and restarts chats that were waiting on a
// CLI that is now installed.
func (a *App) agentInstallsChanged() {
	list := agentcli.CLIInstalls(true)
	a.emit(eventAgentInstallsChanged, list)
	a.usageProvidersChanged()
	go a.providerUpdates().Check("", false)
	installed := make(map[string]bool, len(list))
	for _, it := range list {
		installed[it.AdapterID] = it.Installed
	}
	installerWatch.mu.Lock()
	var retry []string
	for sid, adapterID := range installerWatch.chats {
		if installed[adapterID] {
			retry = append(retry, sid)
		}
	}
	installerWatch.mu.Unlock()
	for _, sid := range retry {
		a.warmChat(sid)
	}
}

// guardMissingCLI makes a typed agent launch offer the install when the CLI is missing.
func (a *App) guardMissingCLI(adapterID, command string) string {
	if a.store == nil {
		return command
	}
	return agentcli.GuardMissingCLI(a.store.DataDir(), adapterID, command)
}

// checkChatCLI shows the not-installed notice (with its install fix) when a
// chat's agent CLI is missing, and reports whether it is.
func (a *App) checkChatCLI(sessionID, adapterID string) error {
	row, ok := agentcli.CLIInstallFor(adapterID)
	if !ok || row.Installed {
		return nil
	}
	name := "The agent"
	if ad, ok := agentcli.Find(adapterID); ok {
		name = ad.Name()
	}
	msg := name + " isn't installed."
	installerWatch.mu.Lock()
	installerWatch.chats[sessionID] = adapterID
	installerWatch.mu.Unlock()
	if a.chat != nil {
		a.chat.UpsertItem(sessionID, chat.Item{
			Kind: "notice",
			ID:   notInstalledNoticeID,
			Tone: "error",
			Text: "Couldn't start the agent. " + msg,
			Fixes: []chat.Fix{{
				Kind:    "install",
				Label:   "Install the agent",
				Command: row.Command,
			}},
		})
	}
	return fmt.Errorf("%s", msg)
}

// chatCLIStarted clears the not-installed notice once the agent starts.
func (a *App) chatCLIStarted(sessionID string) {
	installerWatch.mu.Lock()
	_, waiting := installerWatch.chats[sessionID]
	delete(installerWatch.chats, sessionID)
	installerWatch.mu.Unlock()
	if waiting && a.chat != nil {
		a.chat.RemoveItem(sessionID, notInstalledNoticeID)
	}
}
