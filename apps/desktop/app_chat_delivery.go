package main

import (
	"fmt"
	"strings"
	"syscall"
	"time"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/managed"
	"qterm/internal/procs"
	"qterm/internal/pty"
	"qterm/internal/sessionlaunch"
)

// Everything that reaches an agent without the user typing it (bots, orchestrators,
// schedules, control tools, hand-offs, quick entry) goes through
// submitPrompt and interruptAgent. A chat-view session gets it in its chat;
// a terminal session gets it typed into the PTY. These are internal paths:
// the user's managed-session guards sit on the user-facing bindings only.

// chatProvider looks up the chat provider for an adapter.
func (a *App) chatProvider(adapterID string) (agentcli.ChatProvider, bool) {
	if a.chatProviderFor != nil {
		return a.chatProviderFor(adapterID)
	}
	return agentcli.ChatFor(adapterID)
}

func sessionAdapterID(id, cli string) string {
	if s := strings.TrimSpace(id); s != "" {
		return s
	}
	return strings.TrimSpace(cli)
}

// isChatView reports whether the session is shown as a chat.
func (a *App) isChatView(sessionID string) bool {
	meta, ok := a.sessionMeta(sessionID)
	return ok && meta.View == sessionlaunch.ViewChat
}

// chatRouted reports whether the session's agent runs behind a chat
// connection (chat view, and the adapter has a chat provider).
func (a *App) chatRouted(sessionID string) bool {
	meta, ok := a.sessionMeta(sessionID)
	if !ok || meta.View != sessionlaunch.ViewChat {
		return false
	}
	_, ok = a.chatProvider(sessionAdapterID(meta.AdapterID, meta.AgentCLI))
	return ok
}

// submitPrompt delivers a prompt to the agent in a session. One waiting for its
// usage limit gets it once that has reset.
func (a *App) submitPrompt(sessionID, prompt string) error {
	prompt = strings.TrimSpace(prompt)
	if sessionID == "" || prompt == "" {
		return fmt.Errorf("need a session and a prompt")
	}
	if a.chat != nil && a.isChatView(sessionID) {
		a.loadChatHistory(sessionID)
		// Adds the message to the timeline, then deliverChatPrompt sends it.
		// While the agent is busy it waits its turn behind what is queued.
		_, err := a.chat.SubmitApp(sessionID, prompt, false)
		return err
	}
	return a.typePrompt(sessionID, prompt)
}

// typePrompt types a prompt into the session's PTY and sends it, around
// whatever the user has half-typed there (see pty.SubmitPrompt). Returns
// once the prompt is queued.
func (a *App) typePrompt(sessionID, prompt string) error {
	prompt = strings.TrimSpace(prompt)
	if sessionID == "" || prompt == "" {
		return fmt.Errorf("need a session and a prompt")
	}
	if a.pty == nil {
		return fmt.Errorf("no terminal")
	}
	if _, ok := a.pty.Get(sessionID); !ok {
		return fmt.Errorf("session not found")
	}
	return a.pty.SubmitPrompt(sessionID, pty.PromptText(prompt))
}

// SendPromptToSession is the user sending a prompt (a saved snippet, an
// annotation brief) to an agent session: into its chat in the chat view,
// typed into its terminal otherwise.
func (a *App) SendPromptToSession(sessionID, prompt string) error {
	if err := a.guardUserInput(sessionID); err != nil {
		return err
	}
	if a.chat != nil && a.isChatView(sessionID) {
		a.loadChatHistory(sessionID)
		_, err := a.chat.SubmitUser(sessionID, prompt, nil)
		return err
	}
	return a.submitPrompt(sessionID, prompt)
}

// deliverChatPrompt is the chat timeline's delivery: the chat connection when
// the adapter has one, else the PTY with standing instructions on first use.
// A chat session without an agent adapter is refused rather than typing into
// a plain shell (which would leave the timeline stuck in Working forever).
func (a *App) deliverChatPrompt(sessionID, prompt string, d chat.Delivery) error {
	if a.adapterSupportsChat(sessionID) {
		return a.deliverViaACP(sessionID, prompt, d)
	}
	if meta, ok := a.sessionMeta(sessionID); ok && meta.View == sessionlaunch.ViewChat {
		adapter := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
		if adapter == "" || adapter == "plain" {
			return fmt.Errorf("Select an agent from the model menu before sending.")
		}
	}
	return a.typePrompt(sessionID, a.withStandingInstructions(sessionID, prompt))
}

// interruptAgent stops the agent's current turn. One waiting for a usage limit
// is stopped by not carrying on.
func (a *App) interruptAgent(sessionID string) error {
	if a.chat != nil && a.isChatView(sessionID) {
		_ = a.chat.SetAutoContinue(sessionID, "", false)
	}
	_, err := a.haltAgent(sessionID)
	return err
}

// haltAgent stops the agent's current turn. Messages steered into it that
// the agent never read go back to the front of the queue; it returns their
// queue ids by the timeline item each was.
func (a *App) haltAgent(sessionID string) (map[string]string, error) {
	if conn, ok := a.acpConn(sessionID); ok {
		if a.chat != nil {
			a.chat.NoteStopping(sessionID)
		}
		if cq, ok := conn.(core.ChatQueueCanceler); ok {
			dropped, err := cq.InterruptCancelQueued()
			var back map[string]string
			if a.chat != nil {
				back = a.chat.RequeueUnread(sessionID, dropped)
			}
			return back, err
		}
		return nil, conn.Interrupt()
	}
	return nil, a.interruptUnconnected(sessionID)
}

// interruptUnconnected stops a session with no live chat connection.
func (a *App) interruptUnconnected(sessionID string) error {
	if a.chatRouted(sessionID) {
		// No live connection: nothing is running.
		if a.chat != nil {
			a.chat.SetWorking(sessionID, false)
		}
		return nil
	}
	if meta, ok := a.sessionMeta(sessionID); ok && meta.View == sessionlaunch.ViewChat {
		adapter := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
		if adapter == "" || adapter == "plain" {
			if a.chat != nil {
				a.chat.MarkInterrupted(sessionID)
			}
			return nil
		}
	}
	// Escape, as if the user pressed Esc in the CLI.
	if err := a.WriteSessionInternal(sessionID, "\x1b"); err != nil {
		return err
	}
	if a.chat != nil && a.isChatView(sessionID) {
		a.chat.MarkInterrupted(sessionID)
	}
	a.noteInterrupted(sessionID)
	return nil
}

// guardChatUser is the user's own chat input: refused only on sessions the
// user may just read (bot workers, released team members). Live orchestrator
// members take the user's messages and stops.
func (a *App) guardChatUser(sessionID string) error {
	if a.owners().IsReadOnly(sessionID) {
		return fmt.Errorf("%s", managed.Refusal)
	}
	return nil
}

// stopSession ends everything live behind a session: its chat connection
// and approvals, its timeline, status and PTY. Session meta stays; callers
// that delete the session remove it themselves.
func (a *App) stopSession(sessionID string) {
	if sessionID == "" {
		return
	}
	a.closeSideChat(sessionID)
	a.closeACP(sessionID)
	a.cancelConnectNudgeChecks(sessionID)
	a.instrOnce.Delete(sessionID)
	a.namesShared.Delete(sessionID)
	a.forgetHistory(sessionID)
	if a.chat != nil {
		a.chat.Clear(sessionID)
	}
	if a.pty != nil {
		if _, live := a.pty.Get(sessionID); live {
			_ = a.pty.Kill(sessionID)
		}
	}
	a.activity.Forget(sessionID)
	a.sessionEnded(sessionID)
}

// stopCLIInPTY ends whatever the session's shell is running (the agent CLI)
// and waits briefly for it to go.
func (a *App) stopCLIInPTY(sessionID string) {
	if a.pty == nil {
		return
	}
	shell, ok := a.pty.ShellPID(sessionID)
	if !ok {
		return
	}
	all, err := procs.List()
	if err != nil {
		return
	}
	var children []int
	for _, p := range procs.Descendants(shell, all) {
		if p.PPID == shell {
			children = append(children, p.PID)
		}
	}
	if len(children) == 0 {
		return
	}
	for _, pid := range children {
		_ = syscall.Kill(pid, syscall.SIGTERM)
	}
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		alive := false
		for _, pid := range children {
			if syscall.Kill(pid, 0) == nil {
				alive = true
				break
			}
		}
		if !alive {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
}

// agentLaunchCommand is what is typed to start an agent in a terminal, with
// the user's standing instructions for it and the MCP servers they share.
func (a *App) agentLaunchCommand(adapterID string, opts agentcli.LaunchOptions) (string, error) {
	opts.Instructions, opts.DataDir = a.ResolveAgentInstructions(adapterID), a.store.DataDir()
	opts.MCPServers = a.sharedLaunch(adapterID, opts.Cwd)
	return agentcli.LaunchCommand(adapterID, opts)
}

// agentResumeCommand is the same for continuing a conversation.
func (a *App) agentResumeCommand(adapterID, resumeID, cwd string) (string, error) {
	return agentcli.ResumeCommand(adapterID, agentcli.LaunchOptions{
		ResumeID: resumeID, Instructions: a.ResolveAgentInstructions(adapterID), DataDir: a.store.DataDir(),
		MCPServers: a.sharedLaunch(adapterID, cwd),
	})
}

// launchCLIInPTY types the agent CLI's command into the PTY, continuing the
// session's agent conversation when there is one.
func (a *App) launchCLIInPTY(sessionID string) {
	meta, ok := a.sessionMeta(sessionID)
	if !ok {
		return
	}
	adapterID := sessionAdapterID(meta.AdapterID, meta.AgentCLI)
	if adapterID == "" {
		return
	}
	cmd, err := a.agentLaunchCommand(adapterID, agentcli.LaunchOptions{
		SessionID: sessionID, Cwd: meta.Cwd, ResumeID: meta.AgentSessionID, ExtraArgs: meta.ExtraArgs,
	})
	if (err != nil || strings.TrimSpace(cmd) == "") && meta.AgentSessionID != "" {
		cmd, _ = a.agentResumeCommand(adapterID, meta.AgentSessionID, meta.Cwd)
	}
	if strings.TrimSpace(cmd) == "" {
		return
	}
	if meta.AgentSessionID != "" {
		a.bindAgentSession(meta.AgentSessionID, sessionID)
	}
	a.typeAgentCommand(sessionID, adapterID, cmd, 0)
}

// typeAgentCommand starts an agent in a session's terminal, once the shell has
// had settle to come up and nothing is replacing what the agent runs from. The
// app is typing it, not the user: it goes for managed sessions too.
func (a *App) typeAgentCommand(sessionID, adapterID, command string, settle time.Duration) {
	go func() {
		a.waitForAgent(adapterID, func() {
			a.onPtyData(sessionID, []byte("\x1b[2mUpdating the agent…\x1b[0m\r\n"))
		})
		time.Sleep(settle)
		sess, live := a.pty.Get(sessionID)
		if !live {
			return
		}
		command = a.guardMissingCLI(adapterID, a.onItsAccount(sess, adapterID, strings.TrimSpace(command)))
		_ = a.WriteSessionInternal(sessionID, command+"\r")
	}()
}
