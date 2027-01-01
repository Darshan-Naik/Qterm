package main

import (
	"context"
	"fmt"
	"os/exec"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/cli/acp"
	"qterm/internal/agentcli/core"
	"qterm/internal/ansitext"
	"qterm/internal/chat"
	"qterm/internal/config"
	"qterm/internal/shellenv"
)

// AgentCLIInstall is one agent's own CLI: whether it is on this machine and
// the command that installs it.
type AgentCLIInstall = agentcli.CLIInstall

const (
	eventAgentInstallsChanged = "agent-installs:changed"
	// notInstalledNoticeID is the notice a chat opens on when its agent's CLI
	// is missing; it goes once the agent starts.
	notInstalledNoticeID = "start:not-installed"
	// signInNoticeID is the one it opens on when the agent is signed out.
	signInNoticeID = "start:sign-in"
	// installerPollEvery / installerPollFor bound the fallback re-check for
	// shells without command-end marks.
	installerPollEvery = 3 * time.Second
	installerPollFor   = 15 * time.Minute
)

// installerWatch tracks terminals running an agent installer (session id →
// adapter id) and chats waiting on a missing CLI or a sign-in (session id → adapter id).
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
	if !ok || row.Command == "" {
		return "", fmt.Errorf("No installer for this agent.")
	}
	return a.runAgentSetup("Install", adapterID, agentcli.InstallCommandHere(a.store.DataDir(), adapterID), false, func() bool {
		row, ok := agentcli.CLIInstallFor(adapterID)
		return ok && row.Installed
	})
}

// RunAgentSignIn runs an agent's sign-in in a new visible terminal and
// returns its session id.
func (a *App) RunAgentSignIn(adapterID string) (string, error) {
	return a.runAgentSignIn(adapterID, agentcli.SignInCommand)
}

// RunAgentSignInAway is RunAgentSignIn for a user who is at another computer:
// it can't count on a browser here.
func (a *App) RunAgentSignInAway(adapterID string) (string, error) {
	return a.runAgentSignIn(adapterID, agentcli.SignInAwayCommand)
}

func (a *App) runAgentSignIn(adapterID string, commandOf func(core.Adapter) string) (string, error) {
	adapterID = strings.TrimSpace(adapterID)
	ad, ok := agentcli.Find(adapterID)
	if !ok {
		return "", fmt.Errorf("Unknown agent.")
	}
	command := commandOf(ad)
	if command == "" {
		return "", fmt.Errorf("Sign in from the agent’s own terminal.")
	}
	return a.runAgentSetup("Sign in to", adapterID, command, true, func() bool { return agentcli.SignedIn(adapterID) })
}

// signOutWithin bounds a sign-out, which tells the agent's service.
const signOutWithin = 30 * time.Second

// AgentSignOut signs the user out of an agent on this computer.
func (a *App) AgentSignOut(adapterID string) error {
	ad, ok := agentcli.Find(strings.TrimSpace(adapterID))
	if !ok {
		return fmt.Errorf("Unknown agent.")
	}
	command := core.AboutOf(ad).SignOutCommand
	if command == "" {
		return fmt.Errorf("Sign out from the agent’s own terminal.")
	}
	ctx, cancel := context.WithTimeout(context.Background(), signOutWithin)
	defer cancel()
	cmd := exec.CommandContext(ctx, "/bin/sh", "-c", command)
	home := core.UserHomeDir()
	cmd.Dir, cmd.Env = home, shellenv.Env(home)
	out, err := cmd.CombinedOutput()
	a.agentInstallsChanged()
	if err != nil {
		lines := strings.Split(ansitext.Plain(out), "\n")
		return fmt.Errorf("%s couldn’t sign out. %s", ad.Name(), lines[len(lines)-1])
	}
	return nil
}

// runAgentSetup types a setup command into a new terminal and re-checks every
// agent once it has done its job.
func (a *App) runAgentSetup(verb, adapterID, command string, background bool, done func() bool) (string, error) {
	name := verb + " agent"
	if ad, ok := agentcli.Find(adapterID); ok {
		name = verb + " " + ad.Name()
	}
	dto, err := a.createShellSession("", name, "", "", false)
	if err != nil {
		return "", err
	}
	if background {
		_ = a.store.Update(func(cfg *config.AppConfig) {
			for i := range cfg.Sessions {
				if cfg.Sessions[i].ID == dto.ID {
					cfg.Sessions[i].Background = true
					break
				}
			}
		})
		dto.Background = true
	}
	installerWatch.mu.Lock()
	installerWatch.terminals[dto.ID] = adapterID
	installerWatch.mu.Unlock()
	go func() {
		time.Sleep(150 * time.Millisecond)
		_ = a.WriteSessionInternal(dto.ID, command+"\r")
	}()
	go a.pollAgentSetup(dto.ID, done)
	return dto.ID, nil
}

// pollAgentSetup re-checks while the terminal is open: some shells don't mark
// when a command ends, and some sign-ins leave the agent running.
func (a *App) pollAgentSetup(sessionID string, done func() bool) {
	deadline := time.Now().Add(installerPollFor)
	for time.Now().Before(deadline) {
		time.Sleep(installerPollEvery)
		installerWatch.mu.Lock()
		_, open := installerWatch.terminals[sessionID]
		installerWatch.mu.Unlock()
		if !open {
			return
		}
		if done() {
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
	a.health().SetupChanged()
	a.usageProvidersChanged()
	go a.providerUpdates().Check("", false)
	go a.lookForMissingModels()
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
		notice := chat.Item{
			Kind: "notice",
			ID:   notInstalledNoticeID,
			Tone: "error",
			Text: "Couldn't start the agent. " + msg,
		}
		if row.Command != "" {
			notice.Fixes = []chat.Fix{{
				Kind:    "install",
				Label:   "Install the agent",
				Command: row.Command,
			}}
		}
		a.chat.UpsertItem(sessionID, notice)
	}
	return fmt.Errorf("%s", msg)
}

// noteSignInNeeded offers to sign in when that is why a chat's agent didn't
// start, and starts it again once that is done.
func (a *App) noteSignInNeeded(sessionID string, err error) {
	if a.chat == nil || err == nil || !strings.Contains(err.Error(), acp.ErrSignIn) {
		return
	}
	if meta, ok := a.sessionMeta(sessionID); ok {
		installerWatch.mu.Lock()
		installerWatch.chats[sessionID] = sessionAdapterID(meta.AdapterID, meta.AgentCLI)
		installerWatch.mu.Unlock()
	}
	a.chat.UpsertItem(sessionID, chat.Item{
		Kind: "notice", ID: signInNoticeID, Tone: "error", Text: acp.ErrSignIn,
		Fixes: []chat.Fix{{Kind: "sign-in"}},
	})
}

// chatCLIStarted clears the notices a chat opened on once the agent starts,
// one from before the app was last closed included.
func (a *App) chatCLIStarted(sessionID string) {
	installerWatch.mu.Lock()
	delete(installerWatch.chats, sessionID)
	installerWatch.mu.Unlock()
	if a.chat != nil {
		a.chat.RemoveItem(sessionID, notInstalledNoticeID)
		a.chat.RemoveItem(sessionID, signInNoticeID)
	}
}
