package pullrequest

import (
	"bytes"
	"context"
	"os"
	"os/exec"
	"strings"
	"time"
)

const timeout = 30 * time.Second

// Result is one finished command.
type Result struct {
	Stdout string
	Stderr string
	Code   int
}

// Runner runs a command (gh or git) in dir. Tests swap in a fake.
type Runner func(ctx context.Context, dir, name string, args ...string) Result

// codeMissing marks a binary that is not on PATH.
const codeMissing = 127

// ExecRunner runs real commands with prompts and colour off.
func ExecRunner(ctx context.Context, dir, name string, args ...string) Result {
	bin, err := exec.LookPath(name)
	if err != nil {
		return Result{Stderr: name + ": executable file not found", Code: codeMissing}
	}
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(),
		"GH_PROMPT_DISABLED=1",
		"GH_NO_UPDATE_NOTIFIER=1",
		"NO_COLOR=1",
		"GIT_TERMINAL_PROMPT=0",
	)
	var out, errb bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &errb
	err = cmd.Run()
	res := Result{Stdout: out.String(), Stderr: errb.String()}
	if err == nil {
		return res
	}
	if ee, ok := err.(*exec.ExitError); ok {
		res.Code = ee.ExitCode()
		if res.Code < 0 {
			res.Code = 1
		}
		return res
	}
	if res.Stderr == "" {
		res.Stderr = err.Error()
	}
	res.Code = 1
	return res
}

func (s *Service) gh(cwd string, args ...string) Result {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	return s.run(ctx, cwd, "gh", args...)
}

func (s *Service) git(cwd string, args ...string) Result {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	return s.run(ctx, cwd, "git", args...)
}

// Short, fixable lines for the failures every PR surface runs into.
const (
	msgNoGh      = "GitHub CLI not found. Install it with: brew install gh"
	msgSignedOut = "Not signed in to GitHub. Run: gh auth login"
	msgNoRemote  = "No GitHub remote for this project."
)

// friendly maps gh's setup failures to one short line, or "" for anything else.
func friendly(r Result) string {
	if r.Code == codeMissing {
		return msgNoGh
	}
	low := strings.ToLower(r.Stderr + "\n" + r.Stdout)
	switch {
	case strings.Contains(low, "gh auth login"), strings.Contains(low, "not logged in"),
		strings.Contains(low, "authentication required"), strings.Contains(low, "bad credentials"):
		return msgSignedOut
	case strings.Contains(low, "none of the git remotes"), strings.Contains(low, "no git remotes"),
		strings.Contains(low, "not a git repository"):
		return msgNoRemote
	}
	return ""
}

func errText(r Result) string {
	if f := friendly(r); f != "" {
		return f
	}
	s := strings.TrimSpace(r.Stderr)
	if s == "" {
		s = strings.TrimSpace(r.Stdout)
	}
	if s == "" {
		s = "GitHub CLI command failed"
	}
	return s
}
