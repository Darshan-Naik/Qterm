package main

import (
	"encoding/base64"
	"fmt"
	"os"
	"runtime"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"qterm/internal/config"
	ptymgr "qterm/internal/pty"
)

// A command run from a shell block in a chat. It gets a real terminal, so one
// that signs in through a browser or stops to ask something works as it would
// anywhere, but one kept out of sight: the chat shows what it prints. Opened,
// that same terminal joins the bottom panel, and once the command is over it
// goes on as a shell under what was printed.
type chatRun struct {
	id        string
	sessionID string // the chat it was started from
	meta      config.SessionMeta
	term      *ptymgr.Session

	mu sync.Mutex
	// What it printed so far, until a terminal of the user's keeps that.
	output  []byte
	shown   bool
	ended   bool
	stopped bool
	cleared bool
}

const (
	maxChatRunOutput = 256 << 10
	// Finished runs that can still be opened. Beyond these the oldest go.
	maxEndedChatRuns = 32
	maxChatRunName   = 36

	createdByTerminalPanel = "terminal-panel"
)

// Wide, so little is wrapped. A pane it is opened in fits it to itself.
var chatRunSize = ptymgr.Size{Cols: 120, Rows: 30}

var (
	// shellRunEmit overrides a.emit in unit tests when non-nil.
	shellRunEmitMu sync.RWMutex
	shellRunEmit   func(name string, payload map[string]any)
)

func (a *App) emitShellRun(name string, payload map[string]any) {
	shellRunEmitMu.RLock()
	fn := shellRunEmit
	shellRunEmitMu.RUnlock()
	if fn != nil {
		fn(name, payload)
		return
	}
	a.emit(name, payload)
}

func (a *App) resolveShellRunShell() string {
	if a != nil && a.store != nil {
		if sh := strings.TrimSpace(a.store.Get().Shell); sh != "" {
			return sh
		}
	}
	if sh := strings.TrimSpace(os.Getenv("SHELL")); sh != "" {
		return sh
	}
	if runtime.GOOS == "windows" {
		return "powershell.exe"
	}
	if _, err := os.Stat("/bin/zsh"); err == nil {
		return "/bin/zsh"
	}
	return "/bin/sh"
}

func (a *App) resolveShellRunCwd(sessionID, cwd string) string {
	candidates := []string{strings.TrimSpace(cwd)}
	if sessionID = strings.TrimSpace(sessionID); sessionID != "" && a != nil {
		if a.pty != nil {
			if sess, ok := a.pty.Get(sessionID); ok && sess != nil {
				candidates = append(candidates, strings.TrimSpace(sess.Cwd))
			}
		}
		if meta, ok := a.sessionMeta(sessionID); ok {
			candidates = append(candidates, strings.TrimSpace(meta.Cwd))
		}
	}
	if home, err := os.UserHomeDir(); err == nil {
		candidates = append(candidates, home)
	}
	for _, dir := range candidates {
		if dir == "" {
			continue
		}
		if info, err := os.Stat(dir); err == nil && info.IsDir() {
			return dir
		}
	}
	return ""
}

func (a *App) chatRun(id string) *chatRun {
	a.chatRunsMu.RLock()
	defer a.chatRunsMu.RUnlock()
	return a.chatRuns[id]
}

func (a *App) forgetChatRun(id string) {
	a.chatRunsMu.Lock()
	delete(a.chatRuns, id)
	a.chatRunsMu.Unlock()
}

// chatRunsGoing reports whether a command started from a chat still runs.
func (a *App) chatRunsGoing() bool {
	a.chatRunsMu.RLock()
	defer a.chatRunsMu.RUnlock()
	for _, run := range a.chatRuns {
		run.mu.Lock()
		going := !run.ended
		run.mu.Unlock()
		if going {
			return true
		}
	}
	return false
}

// StartChatShellRun runs a shell block's command and returns the run's id. What
// it prints comes as "chat:shell-output" events, its end as "chat:shell-exit".
func (a *App) StartChatShellRun(sessionID, cwd, command string) (string, error) {
	command = strings.TrimSpace(command)
	if command == "" {
		return "", fmt.Errorf("command is required")
	}
	if a.pty == nil {
		return "", fmt.Errorf("no terminal")
	}
	sessionID = strings.TrimSpace(sessionID)
	chatMeta, _ := a.sessionMeta(sessionID)
	run := &chatRun{id: uuid.NewString(), sessionID: sessionID}
	run.meta = config.SessionMeta{
		ID:        run.id,
		Name:      chatRunName(command),
		ProjectID: chatMeta.ProjectID,
		Cwd:       a.resolveShellRunCwd(sessionID, cwd),
		CreatedAt: time.Now(),
		CreatedBy: createdByTerminalPanel,
	}
	flag := "-c"
	if runtime.GOOS == "windows" {
		flag = "-Command"
	}

	// Known, and held, before it starts: its first output looks it up.
	run.mu.Lock()
	a.chatRunsMu.Lock()
	if a.chatRuns == nil {
		a.chatRuns = map[string]*chatRun{}
	}
	a.chatRuns[run.id] = run
	a.chatRunsMu.Unlock()
	term, err := a.pty.Create(ptymgr.CreateOpts{
		ID: run.id, Name: run.meta.Name, ProjectID: run.meta.ProjectID, Cwd: run.meta.Cwd,
		Argv: []string{a.resolveShellRunShell(), flag, command}, Hidden: true, Size: chatRunSize,
	})
	run.term, run.ended = term, err != nil
	run.mu.Unlock()
	if err != nil {
		a.forgetChatRun(run.id)
		return "", err
	}
	return run.id, nil
}

func chatRunName(command string) string {
	line, _, _ := strings.Cut(command, "\n")
	name := []rune(strings.TrimSpace(line))
	if len(name) > maxChatRunName {
		return string(name[:maxChatRunName-1]) + "…"
	}
	return string(name)
}

// chatRunOutput takes what a run printed to its chat. Reports whether that is
// all there is to do with it: true while no pane shows its terminal.
func (a *App) chatRunOutput(id string, data []byte) bool {
	run := a.chatRun(id)
	if run == nil {
		return false
	}
	run.mu.Lock()
	defer run.mu.Unlock()
	size := a.pty.SizeOf(run.term)
	a.emitShellRun("chat:shell-output", map[string]any{
		"runId": id, "sessionId": run.sessionID, "data": base64.StdEncoding.EncodeToString(data),
		"cols": size.Cols, "rows": size.Rows,
	})
	if run.shown {
		return false
	}
	run.output = append(run.output, data...)
	if over := len(run.output) - maxChatRunOutput; over > maxChatRunOutput {
		run.output = slices.Clone(run.output[over:])
	}
	return true
}

// chatRunEnded is a run's command ending. Reports whether that is all there is
// to do about it: false when the user closed its terminal, or the app is
// quitting.
func (a *App) chatRunEnded(id string, code int) bool {
	run := a.chatRun(id)
	if run == nil {
		return false
	}
	run.mu.Lock()
	run.ended = true
	shown, stopped, cleared := run.shown, run.stopped, run.cleared
	run.mu.Unlock()
	_, onRecord := a.sessionMeta(id)
	stopped = stopped || (shown && !onRecord)
	a.emitShellRun("chat:shell-exit", map[string]any{
		"runId": id, "sessionId": run.sessionID, "exitCode": code, "stopped": stopped,
	})
	if !shown && !cleared {
		a.dropOldChatRuns()
		return true
	}
	a.forgetChatRun(id)
	if !shown {
		return true
	}
	return onRecord && !a.shuttingDown && a.openShellAfter(run) == nil
}

// dropOldChatRuns forgets the finished runs that ended up furthest back.
func (a *App) dropOldChatRuns() {
	a.chatRunsMu.Lock()
	defer a.chatRunsMu.Unlock()
	var ended []*chatRun
	for _, run := range a.chatRuns {
		run.mu.Lock()
		if run.ended {
			ended = append(ended, run)
		}
		run.mu.Unlock()
	}
	slices.SortFunc(ended, func(x, y *chatRun) int { return x.meta.CreatedAt.Compare(y.meta.CreatedAt) })
	for _, run := range ended[:max(0, len(ended)-maxEndedChatRuns)] {
		delete(a.chatRuns, run.id)
	}
}

// openShellAfter has a run's terminal go on as a shell where the command ran.
func (a *App) openShellAfter(run *chatRun) error {
	_, err := a.pty.Create(ptymgr.CreateOpts{
		ID: run.id, Name: run.meta.Name, ProjectID: run.meta.ProjectID, Cwd: run.meta.Cwd,
		CreatedAt: run.meta.CreatedAt, Size: a.pty.SizeOf(run.term),
	})
	return err
}

// ShowChatShellRun makes a run's terminal one of the bottom panel's, with all
// it has printed, to read it there or answer what it asks.
func (a *App) ShowChatShellRun(runID string) (SessionDTO, error) {
	run := a.chatRun(strings.TrimSpace(runID))
	if run == nil {
		if _, ok := a.sessionMeta(runID); ok {
			return a.sessionDTOFromID(runID), nil
		}
		return SessionDTO{}, fmt.Errorf("That terminal is closed. Run the command again.")
	}
	// On record first: a command that ends once it is shown looks for that.
	if _, ok := a.sessionMeta(run.id); !ok {
		if err := a.store.Update(func(cfg *config.AppConfig) {
			cfg.Sessions = append(cfg.Sessions, run.meta)
		}); err != nil {
			return SessionDTO{}, err
		}
	}
	run.mu.Lock()
	first, ended := !run.shown, run.ended
	if first {
		run.shown = true
		if a.scrollback != nil && len(run.output) > 0 {
			a.scrollback.Append(run.id, run.output)
		}
		run.output = nil
	}
	run.mu.Unlock()
	if first && ended {
		a.forgetChatRun(run.id)
		if err := a.openShellAfter(run); err != nil {
			a.removeSessionMeta(run.id)
			return SessionDTO{}, err
		}
	}
	a.pty.Reveal(run.id)
	a.emit("sessions:changed")
	return a.sessionDTOFromID(run.id), nil
}

// StopChatShellRun ends a run's command.
func (a *App) StopChatShellRun(runID string) error {
	run := a.chatRun(strings.TrimSpace(runID))
	if run == nil {
		return nil
	}
	run.mu.Lock()
	going := !run.ended
	run.stopped = run.stopped || going
	run.mu.Unlock()
	if !going {
		return nil
	}
	return a.pty.Kill(run.id)
}

// ClearChatShellRun ends a run and lets go of what it printed. A terminal the
// user opened stays theirs.
func (a *App) ClearChatShellRun(runID string) error {
	run := a.chatRun(strings.TrimSpace(runID))
	if run == nil {
		return nil
	}
	run.mu.Lock()
	run.cleared = true
	ended := run.ended
	run.mu.Unlock()
	if ended {
		a.forgetChatRun(run.id)
		return nil
	}
	return a.StopChatShellRun(run.id)
}
