// Package devtools checks the command-line tools a project's git and pull
// request features lean on, and says what fixes each missing one. Every fix
// is a command the user runs in a terminal (an install or a sign-in) or a
// page to open.
package devtools

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli/core"
)

// Fix is what resolves a problem: a command to run in a terminal, or a URL.
type Fix struct {
	Label   string `json:"label"`
	Command string `json:"command,omitempty"`
	URL     string `json:"url,omitempty"`
}

// Problem is one missing or unset-up tool.
type Problem struct {
	Tool    string `json:"tool"` // git | git-lfs | gh
	Message string `json:"message"`
	Fix     Fix    `json:"fix"`
}

const checkTimeout = 10 * time.Second

// Env is how a check sees the machine; swapped in tests.
type Env struct {
	Has    func(bin string) bool
	Runs   func(dir, bin string, args ...string) bool
	Output func(dir, bin string, args ...string) string
	Read   func(path string) string
	Darwin bool
}

// SystemEnv uses the user's PATH and real commands.
func SystemEnv() Env {
	return Env{
		Has: func(bin string) bool {
			_, ok := core.LookPath([]string{bin})
			return ok
		},
		Runs: func(dir, bin string, args ...string) bool {
			_, err := runCmd(dir, bin, args...)
			return err == nil
		},
		Output: func(dir, bin string, args ...string) string {
			out, _ := runCmd(dir, bin, args...)
			return out
		},
		Read: func(path string) string {
			b, _ := os.ReadFile(path)
			return string(b)
		},
		Darwin: runtime.GOOS == "darwin",
	}
}

func runCmd(dir, bin string, args ...string) (string, error) {
	core.EnsureUserPath()
	ctx, cancel := context.WithTimeout(context.Background(), checkTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "GH_PROMPT_DISABLED=1", "GIT_TERMINAL_PROMPT=0")
	out, err := cmd.Output()
	return string(out), err
}

// steps joins commands into the one command a terminal is handed.
func steps(cmds ...string) string { return "sh -c '" + strings.Join(cmds, " && ") + "'" }

var lfsRE = regexp.MustCompile(`filter=lfs`)

// Check lists what the project at path is missing for git and pull requests.
func Check(path string, env Env) []Problem {
	problems := []Problem{}
	if !env.Runs(path, "git", "--version") {
		fix := Fix{Label: "Get Git", URL: "https://git-scm.com/downloads"}
		if env.Darwin {
			fix = Fix{Label: "Install Git", Command: "xcode-select --install"}
		}
		// Nothing below can be told without it.
		return append(problems, Problem{Tool: "git", Message: "Git isn't installed.", Fix: fix})
	}
	if path == "" || strings.TrimSpace(env.Output(path, "git", "rev-parse", "--is-inside-work-tree")) != "true" {
		return problems
	}
	brew := env.Has("brew")
	if lfsRE.MatchString(env.Read(filepath.Join(path, ".gitattributes"))) && !env.Runs(path, "git", "lfs", "version") {
		fix := Fix{Label: "Get Git LFS", URL: "https://git-lfs.com"}
		if brew {
			fix = Fix{Label: "Install Git LFS", Command: steps("brew install git-lfs", "git lfs install")}
		}
		problems = append(problems, Problem{Tool: "git-lfs", Message: "This repository uses Git LFS, which isn't installed.", Fix: fix})
	}
	if strings.Contains(strings.ToLower(env.Output(path, "git", "remote", "-v")), "github") {
		switch {
		case !env.Has("gh"):
			fix := Fix{Label: "Get the GitHub CLI", URL: "https://cli.github.com"}
			if brew {
				fix = Fix{Label: "Install the GitHub CLI", Command: "brew install gh"}
			}
			problems = append(problems, Problem{Tool: "gh", Message: "Pull requests need the GitHub CLI (gh).", Fix: fix})
		case !env.Runs(path, "gh", "auth", "status"):
			problems = append(problems, Problem{Tool: "gh", Message: "The GitHub CLI isn't signed in.", Fix: Fix{Label: "Sign in to GitHub", Command: "gh auth login"}})
		}
	}
	return problems
}

// cacheTTL keeps repeated panel opens off the subprocesses; fixes ask fresh.
const cacheTTL = 60 * time.Second

type entry struct {
	at       time.Time
	problems []Problem
	done     chan struct{}
}

var (
	mu    sync.Mutex
	cache = map[string]*entry{}
)

// Cached runs Check with a short per-path cache; callers asking at once share
// one check. fresh skips the cache and any check already under way.
func Cached(path string, fresh bool) []Problem {
	mu.Lock()
	if e, ok := cache[path]; ok && !fresh {
		select {
		case <-e.done:
			if time.Since(e.at) < cacheTTL {
				mu.Unlock()
				return e.problems
			}
		default:
			mu.Unlock()
			<-e.done
			return e.problems
		}
	}
	e := &entry{done: make(chan struct{})}
	cache[path] = e
	mu.Unlock()
	e.problems = Check(path, SystemEnv())
	e.at = time.Now()
	close(e.done)
	return e.problems
}
