package git

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
)

const (
	timeoutQuick = 8 * time.Second
	// Reading history or a whole branch's diff takes a while in a big repo.
	timeoutRead = 60 * time.Second
	// Long enough for a checkout of a big repo and the hooks it runs: git
	// stopped halfway leaves the files half switched.
	timeoutMutate  = 5 * time.Minute
	timeoutNetwork = 5 * time.Minute
	// Commit and push run the repo's hooks (lint, tests), which can take minutes.
	timeoutHooks = 10 * time.Minute
	lockRetries  = 6
)

// readFlags make output the same whatever the user's git config says: paths
// as they are rather than escaped, and patches with their a/ and b/ prefixes.
// Reads also leave the index lock alone.
var readFlags = []string{
	"--no-optional-locks",
	"-c", "core.quotePath=false",
	"-c", "diff.noprefix=false",
	"-c", "diff.mnemonicPrefix=false",
}

// unattended: nobody can answer a prompt here, so git fails with the reason
// instead of waiting, and takes the message it has where it would open an
// editor. GIT_EDITOR wins over core.editor, so an exported one is set here too.
var unattended = []string{"GIT_TERMINAL_PROMPT=0", "GIT_EDITOR=true", "GIT_SEQUENCE_EDITOR=true"}

// stopGrace is how long git gets to clean up its lock files once told to stop.
const stopGrace = 5 * time.Second

var (
	repoMu   sync.Mutex
	repoLock = map[string]*sync.Mutex{}
)

func lockRepo(dir string) func() {
	repoMu.Lock()
	m, ok := repoLock[dir]
	if !ok {
		m = &sync.Mutex{}
		repoLock[dir] = m
	}
	repoMu.Unlock()
	m.Lock()
	return m.Unlock
}

func run(dir string, timeout time.Duration, args ...string) (stdout, stderr string, err error) {
	return runLocked(dir, timeout, false, args...)
}

func runRead(dir string, timeout time.Duration, args ...string) (stdout, stderr string, err error) {
	return runLocked(dir, timeout, true, args...)
}

// runLocked serialises mutating calls per repo. Reads skip the lock (they pass
// --no-optional-locks), so status and diffs stay live during a slow push or
// fetch. Every mutation retires in-flight status reads so the next refresh
// sees its result.
func runLocked(dir string, timeout time.Duration, readOnly bool, args ...string) (stdout, stderr string, err error) {
	gitArgs := args
	if readOnly {
		gitArgs = append(append([]string{}, readFlags...), args...)
	} else {
		unlock := lockRepo(dir)
		defer unlock()
		defer retireInflightReads()
	}
	for i := 0; i < lockRetries; i++ {
		stdout, stderr, err = runOnce(dir, timeout, gitArgs...)
		if err == nil || !isIndexLock(stderr) {
			return stdout, stderr, err
		}
		time.Sleep(time.Duration(50*(i+1)) * time.Millisecond)
	}
	return stdout, stderr, err
}

// runReadEnv is a read with variables of its own on top.
func runReadEnv(dir string, timeout time.Duration, env []string, args ...string) (stdout, stderr string, err error) {
	return runOnceEnv(dir, timeout, env, append(append([]string{}, readFlags...), args...)...)
}

func runOnce(dir string, timeout time.Duration, args ...string) (stdout, stderr string, err error) {
	return runOnceEnv(dir, timeout, nil, args...)
}

func runOnceEnv(dir string, timeout time.Duration, env []string, args ...string) (stdout, stderr string, err error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "git", args...)
	cmd.Dir = dir
	cmd.Cancel = func() error { return cmd.Process.Signal(os.Interrupt) }
	cmd.WaitDelay = stopGrace
	cmd.Env = append(append(os.Environ(), unattended...), env...)
	var out, errb bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &errb
	err = cmd.Run()
	if ctx.Err() == context.DeadlineExceeded {
		err = fmt.Errorf("git took longer than %s", timeout)
	}
	return out.String(), errb.String(), err
}

// runShell executes a full shell command string in dir (used for worktree scripts).
func runShell(dir string, timeout time.Duration, command string) (stdout, stderr string, err error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "/bin/bash", "-lc", command)
	cmd.Dir = dir
	var out, errb bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &errb
	err = cmd.Run()
	return out.String(), errb.String(), err
}

func isIndexLock(stderr string) bool {
	s := strings.ToLower(stderr)
	return strings.Contains(s, "index.lock") ||
		(strings.Contains(s, "unable to create") && strings.Contains(s, ".lock"))
}

func resultFrom(err error, stdout, stderr string, args ...string) Result {
	r := Result{
		OK:     err == nil,
		Stdout: strings.TrimSpace(stdout),
		Stderr: strings.TrimSpace(stderr),
		Cmd:    "git " + strings.Join(args, " "),
	}
	if err != nil && r.Stderr == "" {
		r.Stderr = err.Error()
	}
	if !r.OK && isIndexLock(r.Stderr) {
		r.Stderr = "Git is busy in this repo (index lock). Wait a second and try again."
	}
	return r
}

func withRoot(path string, fn func(root string) Result) Result {
	root, err := findRoot(path)
	if err != nil || root == "" {
		return Result{Stderr: "not a git repository"}
	}
	return fn(root)
}
