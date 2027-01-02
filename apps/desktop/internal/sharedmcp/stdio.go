package sharedmcp

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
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
	setProcGroup(cmd)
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
	ended := make(chan struct{})
	var ending sync.Once
	end := func(wait time.Duration, sig os.Signal) {
		ending.Do(func() {
			go func() {
				for i, step := range []os.Signal{sig, os.Kill} {
					select {
					case <-ended:
						return
					case <-time.After(wait):
					}
					if i == 0 {
						signalProcGroup(cmd, step)
					} else {
						killProcGroup(cmd)
					}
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
				signalProcGroup(cmd, syscall.SIGTERM)
				return
			case sig := <-opts.signals:
				signalProcGroup(cmd, sig)
				end(closeGrace, syscall.SIGTERM)
			}
		}
	}()
	err = cmd.Wait()
	stderr.Flush()
	close(ended)
	killProcGroup(cmd)
	return processExitCode(cmd.ProcessState, err)
}

// findCommand is where a command is on the user's own PATH.
func findCommand(command, dir string, env []string) (string, error) {
	command = core.ExpandHome(command)
	if strings.ContainsAny(command, `/\`) {
		if !filepath.IsAbs(command) {
			command = filepath.Join(dir, command)
		}
		if found := findRunnable(command, env); found != "" {
			return found, nil
		}
		return "", fmt.Errorf("There is no command at %s.", command)
	}
	path, _ := envOf(env, "PATH")
	for _, at := range filepath.SplitList(path) {
		if !filepath.IsAbs(at) {
			continue
		}
		if found := findRunnable(filepath.Join(at, command), env); found != "" {
			return found, nil
		}
	}
	return "", fmt.Errorf("%s isn’t installed on this computer, or isn’t on your PATH.", command)
}

func findRunnable(candidate string, env []string) string {
	if runnable(candidate) {
		return candidate
	}
	if runtime.GOOS != "windows" {
		return ""
	}
	pathext, _ := envOf(env, "PATHEXT")
	if pathext == "" {
		pathext = ".COM;.EXE;.BAT;.CMD"
	}
	for _, ext := range strings.Split(pathext, ";") {
		ext = strings.TrimSpace(ext)
		if ext == "" {
			continue
		}
		if p := candidate + ext; runnable(p) {
			return p
		}
	}
	return ""
}

func runnable(path string) bool {
	st, err := os.Stat(path)
	if err != nil || st.IsDir() {
		return false
	}
	if runtime.GOOS == "windows" {
		return true
	}
	return st.Mode()&0o111 != 0
}
