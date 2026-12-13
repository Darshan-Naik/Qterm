package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/google/uuid"
)

type activeShellRun struct {
	id      string
	cancel  context.CancelFunc
	cmd     *exec.Cmd
	mu      sync.Mutex
	pgid    int
	stopped atomic.Bool
}

var (
	shellRunsMu sync.Mutex
	shellRuns   = map[string]*activeShellRun{}

	// shellRunEmitter overrides a.emit in unit tests when non-nil.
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

// StartChatShellRun executes a shell command for an inline chat shell card and
// streams merged stdout/stderr chunks via "chat:shell-output" followed by a
// terminal "chat:shell-exit" event.
func (a *App) StartChatShellRun(sessionID, cwd, command string) (string, error) {
	command = strings.TrimSpace(command)
	if command == "" {
		return "", fmt.Errorf("command is required")
	}
	sessionID = strings.TrimSpace(sessionID)
	runID := uuid.NewString()
	if len(runID) > 12 {
		runID = runID[:12]
	}

	shell := a.resolveShellRunShell()
	dir := a.resolveShellRunCwd(sessionID, cwd)

	ctx, cancel := context.WithCancel(context.Background())
	var cmd *exec.Cmd
	if runtime.GOOS == "windows" {
		cmd = exec.CommandContext(ctx, shell, "-Command", command)
	} else {
		cmd = exec.CommandContext(ctx, shell, "-c", command)
		cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	}
	if dir != "" {
		cmd.Dir = dir
	}

	r, w, err := os.Pipe()
	if err != nil {
		cancel()
		return "", err
	}
	cmd.Stdout = w
	cmd.Stderr = w

	if err := cmd.Start(); err != nil {
		_ = r.Close()
		_ = w.Close()
		cancel()
		return "", err
	}
	// Close the parent's copy of the write end so reading r sees EOF once the
	// child process and any grandchildren exit.
	_ = w.Close()

	run := &activeShellRun{
		id:     runID,
		cancel: cancel,
		cmd:    cmd,
	}
	if cmd.Process != nil {
		run.pgid = cmd.Process.Pid
	}

	shellRunsMu.Lock()
	shellRuns[runID] = run
	shellRunsMu.Unlock()

	go a.watchChatShellRun(run, sessionID, r)
	return runID, nil
}

func (a *App) watchChatShellRun(run *activeShellRun, sessionID string, r *os.File) {
	defer func() {
		_ = r.Close()
		run.cancel()
		shellRunsMu.Lock()
		delete(shellRuns, run.id)
		shellRunsMu.Unlock()
	}()

	buf := make([]byte, 4096)
	for {
		n, err := r.Read(buf)
		if n > 0 {
			chunk := string(buf[:n])
			a.emitShellRun("chat:shell-output", map[string]any{
				"runId":     run.id,
				"sessionId": sessionID,
				"chunk":     chunk,
			})
		}
		if err != nil {
			if !errors.Is(err, io.EOF) && !errors.Is(err, os.ErrClosed) {
				// Best-effort read; exit code from Wait carries failure state.
			}
			break
		}
	}

	err := run.cmd.Wait()
	stopped := run.stopped.Load()
	code := 0
	if err != nil {
		var exitErr *exec.ExitError
		if errors.As(err, &exitErr) {
			code = exitErr.ExitCode()
		} else {
			code = 1
		}
	}
	if stopped && code == 0 {
		code = 130
	}
	a.emitShellRun("chat:shell-exit", map[string]any{
		"runId":     run.id,
		"sessionId": sessionID,
		"exitCode":  code,
		"stopped":   stopped,
	})
}

// StopChatShellRun cancels an active inline chat shell run and terminates its
// process group.
func (a *App) StopChatShellRun(runID string) error {
	runID = strings.TrimSpace(runID)
	if runID == "" {
		return fmt.Errorf("runId is required")
	}
	shellRunsMu.Lock()
	run := shellRuns[runID]
	shellRunsMu.Unlock()
	if run == nil {
		return nil
	}
	run.stopped.Store(true)
	run.mu.Lock()
	pgid := run.pgid
	run.mu.Unlock()
	if runtime.GOOS != "windows" && pgid > 0 {
		// Signal the whole process group so subshells and child processes stop immediately.
		_ = syscall.Kill(-pgid, syscall.SIGTERM)
		go func(id int) {
			time.Sleep(150 * time.Millisecond)
			_ = syscall.Kill(-id, syscall.SIGKILL)
		}(pgid)
	}
	run.cancel()
	return nil
}
