package sharedmcp

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/shellenv"
)

// closeGrace is what a command gets to end by itself once nobody talks to it any
// more, and again once it was asked to.
const closeGrace = 3 * time.Second

// startError is a command that couldn't be run at all.
type startError struct{ error }

// runStdio runs a server's own command. The agent's end of its output is the
// command's own; its input is passed on, so that the command is left alone when
// this process goes, however it goes. ctx ends it, and signals are passed on.
func (s *Store) runStdio(ctx context.Context, server Server, in io.Reader, out io.Writer, opts runOptions) (int, error) {
	env := shellenv.Once(opts.dir)
	config := expanded(server.Config, env)
	env = withoutOwn(env)
	for key, value := range config.Env {
		env = append(env, key+"="+value)
	}
	bin, err := findCommand(config.Command, opts.dir, env)
	if err != nil {
		return 1, startError{err}
	}
	stderr := newRedactingWriter(opts.stderr, config)
	cmd := exec.Command(bin, config.Args...)
	cmd.Dir, cmd.Env = opts.dir, env
	cmd.Stdout, cmd.Stderr = out, stderr
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	// What it leaves behind may hold its output open.
	cmd.WaitDelay = closeGrace
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return 1, startError{err}
	}
	if err := cmd.Start(); err != nil {
		return 1, startError{errors.New(hidden(err.Error(), config))}
	}
	// It is the first of its own group: npx and the like start the real server
	// as a child, which would outlive them.
	group := -cmd.Process.Pid
	ended := make(chan struct{})
	var ending sync.Once
	end := func(wait time.Duration, sig syscall.Signal) {
		ending.Do(func() {
			go func() {
				for _, step := range []syscall.Signal{sig, syscall.SIGKILL} {
					select {
					case <-ended:
						return
					case <-time.After(wait):
					}
					_ = syscall.Kill(group, step)
					wait = closeGrace
				}
			}()
		})
	}
	go func() {
		_, _ = io.Copy(stdin, in)
		_ = stdin.Close()
		end(closeGrace, syscall.SIGTERM)
	}()
	go func() {
		for {
			select {
			case <-ended:
				return
			case <-ctx.Done():
				end(0, syscall.SIGTERM)
				// It may be waiting its turn behind a quieter ending.
				_ = syscall.Kill(group, syscall.SIGTERM)
				return
			case sig := <-opts.signals:
				if sig, ok := sig.(syscall.Signal); ok {
					_ = syscall.Kill(group, sig)
				}
				end(closeGrace, syscall.SIGTERM)
			}
		}
	}()
	err = cmd.Wait()
	stderr.Flush()
	close(ended)
	_ = syscall.Kill(group, syscall.SIGKILL)
	if status, ok := cmd.ProcessState.Sys().(syscall.WaitStatus); ok && status.Signaled() {
		return 128 + int(status.Signal()), nil
	}
	if code := cmd.ProcessState.ExitCode(); code >= 0 {
		return code, nil
	}
	return 1, err
}

// findCommand is where a command is on the user's own PATH.
func findCommand(command, dir string, env []string) (string, error) {
	command = core.ExpandHome(command)
	if strings.Contains(command, "/") {
		if !filepath.IsAbs(command) {
			command = filepath.Join(dir, command)
		}
		if !runnable(command) {
			return "", fmt.Errorf("There is no command at %s.", command)
		}
		return command, nil
	}
	path, _ := envOf(env, "PATH")
	for _, at := range filepath.SplitList(path) {
		if found := filepath.Join(at, command); filepath.IsAbs(at) && runnable(found) {
			return found, nil
		}
	}
	return "", fmt.Errorf("%s isn’t installed on this computer, or isn’t on your PATH.", command)
}

func runnable(path string) bool {
	st, err := os.Stat(path)
	return err == nil && !st.IsDir() && st.Mode()&0o111 != 0
}
