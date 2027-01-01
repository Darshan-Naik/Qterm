// Package commitmsg writes a commit message for the staged diff by running an
// installed agent CLI once, headless, in its print mode.
package commitmsg

import (
	"bytes"
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"qterm/internal/agentcli/core"
	"qterm/internal/git"
)

const (
	// maxDiffChars keeps the prompt small enough for a fast, cheap reply.
	maxDiffChars = 60_000
	runTimeout   = 90 * time.Second
	gitTimeout   = 10 * time.Second
	maxErrorLen  = 160
)

// Result is what the panel gets back.
type Result struct {
	OK      bool   `json:"ok"`
	Message string `json:"message"`
	Error   string `json:"error,omitempty"`
	// Agent is the display name of the CLI that wrote it; empty when the
	// message was derived locally because no agent CLI is installed.
	Agent string `json:"agent,omitempty"`
}

// runner is one agent CLI's one-shot print mode.
type runner struct {
	id   string
	name string
	bins []string
	// build returns argv (without the binary) and what to write to stdin.
	// out is a temp file path for CLIs that write their answer to a file.
	build func(prompt, out string) (args []string, stdin string)
	// quick is the model it runs on unless told otherwise; "" leaves that to it.
	quick string
	// on are the flags for a model and an effort, either of them empty.
	on func(model, effort string) []string
	// usesOutFile: the answer is read from out instead of stdout.
	usesOutFile bool
}

var runners = []runner{
	{
		id: "claude", name: "Claude Code", bins: []string{"claude"},
		build: func(prompt, _ string) ([]string, string) {
			// No tools (the diff is in the prompt), no saved session, and only
			// the user's own settings so a broken project file can't abort it.
			return []string{
				"-p", "--output-format", "text",
				"--no-session-persistence", "--setting-sources", "user", "--tools", "",
			}, prompt
		},
		quick: "haiku", on: flags("--model", "--effort"),
	},
	{
		id: "codex", name: "Codex", bins: []string{"codex"},
		build: func(prompt, out string) ([]string, string) {
			return []string{
				"-a", "never", "exec", "--ephemeral", "--skip-git-repo-check",
				"--sandbox", "read-only", "--color", "never", "-o", out, "-",
			}, prompt
		},
		usesOutFile: true,
		on: func(model, effort string) []string {
			// As settings: a flag of its own before "exec" may not reach it.
			var args []string
			if model != "" {
				args = append(args, "-c", "model="+strconv.Quote(model))
			}
			if effort != "" {
				args = append(args, "-c", "model_reasoning_effort="+strconv.Quote(effort))
			}
			return args
		},
	},
	{
		id: "cursor", name: "Cursor Agent", bins: []string{"cursor-agent"},
		build: func(prompt, _ string) ([]string, string) {
			return []string{"-p", "--output-format", "text", "--mode", "ask", prompt}, ""
		},
		on: flags("--model", ""),
	},
	{
		id: "gemini", name: "Gemini CLI", bins: []string{"gemini"},
		build: func(prompt, _ string) ([]string, string) {
			return []string{"-p", prompt}, ""
		},
		on: flags("-m", ""),
	},
	{
		id: "agy", name: "Antigravity", bins: []string{"agy", "antigravity"},
		build: func(prompt, _ string) ([]string, string) {
			return []string{"--print", "--output-format", "text", "--disable-slash-commands"}, prompt
		},
		on: flags("--model", "--effort"),
	},
	{
		id: "grok", name: "Grok Build", bins: []string{"grok"},
		build: func(prompt, _ string) ([]string, string) {
			return []string{"-p", prompt}, ""
		},
		on: flags("-m", ""),
	},
}

// flags is how most CLIs take a model and an effort: a flag each, "" for one it
// has none for.
func flags(modelFlag, effortFlag string) func(model, effort string) []string {
	return func(model, effort string) []string {
		var out []string
		if model != "" && modelFlag != "" {
			out = append(out, modelFlag, model)
		}
		if effort != "" && effortFlag != "" {
			out = append(out, effortFlag, effort)
		}
		return out
	}
}

// Agents are the ones that can write a commit message, by id.
func Agents() []string {
	out := make([]string, 0, len(runners))
	for _, r := range runners {
		out = append(out, r.id)
	}
	return out
}

// Choice is who writes the message: the agent, with the model and effort if they
// were picked. Another one stands in when it isn't installed, on its own terms.
type Choice struct {
	Agent, Model, Effort string
}

// argv is how an agent is started for a message.
func (c Choice) argv(agent pick, prompt, out string) (args []string, stdin string) {
	args, stdin = agent.build(prompt, out)
	model, effort := agent.quick, ""
	if c.Agent == agent.id && c.Model != "" {
		model, effort = c.Model, c.Effort
	}
	// First, as some take the prompt itself last.
	return append(agent.on(model, effort), args...), stdin
}

// lookPath finds an installed binary; tests swap it for a fake.
var (
	defaultLookPath = core.LookPath
	lookPath        = defaultLookPath
)

type pick struct {
	runner
	path string
}

// choose prefers the configured default agent, else the first installed one.
func choose(preferred string) (pick, bool) {
	ordered := make([]runner, 0, len(runners))
	for _, r := range runners {
		if r.id == preferred {
			ordered = append(ordered, r)
		}
	}
	for _, r := range runners {
		if r.id != preferred {
			ordered = append(ordered, r)
		}
	}
	for _, r := range ordered {
		if p, ok := lookPath(r.bins); ok {
			return pick{runner: r, path: p}, true
		}
	}
	return pick{}, false
}

var (
	inflightMu sync.Mutex
	inflight   = map[string]*call{}
)

type call struct {
	done chan struct{}
	res  Result
}

// Generate writes a message for what is staged in the repo at path. Two
// requests for the same repo share one agent run.
// env changes what an agent is run with, by its id: the account it works on.
func Generate(path string, choice Choice, env func(agentID string) core.EnvChange) Result {
	root, err := repoRoot(path)
	if err != nil {
		return Result{Error: "Not a git repository."}
	}
	inflightMu.Lock()
	if c, ok := inflight[root]; ok {
		inflightMu.Unlock()
		<-c.done
		return c.res
	}
	c := &call{done: make(chan struct{})}
	inflight[root] = c
	inflightMu.Unlock()

	c.res = generate(root, choice, env)

	inflightMu.Lock()
	delete(inflight, root)
	inflightMu.Unlock()
	close(c.done)
	return c.res
}

func generate(root string, choice Choice, env func(string) core.EnvChange) Result {
	diff, err := gitRead(root, "diff", "--cached", "--no-color", "-M")
	if err != nil {
		return Result{Error: "Could not read the staged changes."}
	}
	if strings.TrimSpace(diff) == "" {
		return Result{Error: "Stage files to suggest a message."}
	}
	agent, ok := choose(choice.Agent)
	if !ok {
		// No agent CLI on this machine: a plain summary beats nothing.
		local := git.SuggestCommitMessage(root)
		return Result{OK: local.OK, Message: local.Message, Error: local.Error}
	}
	prompt := buildPrompt(root, diff)
	msg, err := runAgent(root, agent, choice, prompt, env)
	if err != nil {
		return Result{Error: agent.name + ": " + err.Error(), Agent: agent.name}
	}
	return Result{OK: true, Message: msg, Agent: agent.name}
}

func buildPrompt(root, diff string) string {
	var b strings.Builder
	b.WriteString("Write a git commit message for the staged diff below.\n")
	b.WriteString("- First line: a conventional-commit subject, at most 72 characters, no trailing period.\n")
	b.WriteString("- Add a blank line and a short body (1 to 3 lines) only when the subject can't say why.\n")
	b.WriteString("- Reply with the message only: no quotes, no code fences, no preamble.\n")
	b.WriteString("- Use only the diff below. Do not run tools, read files or change anything.\n")
	if branch, err := gitRead(root, "symbolic-ref", "--short", "HEAD"); err == nil && strings.TrimSpace(branch) != "" {
		b.WriteString("\nBranch: " + strings.TrimSpace(branch) + "\n")
	}
	if log, err := gitRead(root, "log", "-n", "8", "--format=%s"); err == nil && strings.TrimSpace(log) != "" {
		b.WriteString("\nRecent subjects in this repo (match their style):\n")
		for _, line := range strings.Split(strings.TrimSpace(log), "\n") {
			b.WriteString("  " + line + "\n")
		}
	}
	if len(diff) > maxDiffChars {
		if stat, err := gitRead(root, "diff", "--cached", "--stat=120"); err == nil {
			b.WriteString("\nSummary of every staged file:\n" + stat)
		}
	}
	b.WriteString("\nDiff:\n")
	b.WriteString(truncateDiff(diff, maxDiffChars))
	return b.String()
}

// truncateDiff cuts at a line boundary under max and says so.
func truncateDiff(diff string, max int) string {
	if len(diff) <= max {
		return diff
	}
	cut := diff[:max]
	if i := strings.LastIndexByte(cut, '\n'); i > 0 {
		cut = cut[:i+1]
	}
	return cut + "... [diff truncated]\n"
}

var errTimeout = errors.New("took too long. Try again")

func runAgent(root string, agent pick, choice Choice, prompt string, env func(string) core.EnvChange) (string, error) {
	outFile := ""
	if agent.usesOutFile {
		dir, err := os.MkdirTemp("", "qterm-commitmsg-")
		if err != nil {
			return "", err
		}
		defer os.RemoveAll(dir)
		outFile = filepath.Join(dir, "message.txt")
	}
	args, stdin := choice.argv(agent, prompt, outFile)

	ctx, cancel := context.WithTimeout(context.Background(), runTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, agent.path, args...)
	cmd.Dir = root
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "NO_COLOR=1", "TERM=dumb")
	if env != nil {
		cmd.Env = env(agent.id).Apply(cmd.Env)
	}
	setProcessGroup(cmd)
	// A helper left holding stdout must not keep the call waiting.
	cmd.WaitDelay = 2 * time.Second
	if stdin != "" {
		cmd.Stdin = strings.NewReader(stdin)
	}
	var out, errb bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &errb
	runErr := cmd.Run()
	if ctx.Err() == context.DeadlineExceeded {
		return "", errTimeout
	}
	raw := out.String()
	if outFile != "" {
		if b, err := os.ReadFile(outFile); err == nil && strings.TrimSpace(string(b)) != "" {
			raw = string(b)
		}
	}
	if runErr != nil {
		// Print modes report their own failure on stdout; stderr tends to
		// hold unrelated warnings, so it is the fallback.
		return "", errors.New(shortError(out.String(), errb.String(), runErr))
	}
	msg := cleanOutput(raw)
	if msg == "" {
		return "", errors.New("returned an empty message")
	}
	return msg, nil
}

var (
	ansiRE  = regexp.MustCompile(`\x1b\[[0-9;?]*[ -/]*[@-~]`)
	fenceRE = regexp.MustCompile("(?s)^```[\\w-]*\\n?(.*?)\\n?```$")
)

// cleanOutput strips what models add despite being asked not to: colour
// codes, a code fence, a "Commit message:" lead-in, wrapping quotes.
func cleanOutput(raw string) string {
	s := strings.TrimSpace(ansiRE.ReplaceAllString(raw, ""))
	if m := fenceRE.FindStringSubmatch(s); m != nil {
		s = strings.TrimSpace(m[1])
	}
	lower := strings.ToLower(s)
	for _, lead := range []string{"commit message:", "here is the commit message:", "here's the commit message:"} {
		if strings.HasPrefix(lower, lead) {
			s = strings.TrimSpace(s[len(lead):])
			break
		}
	}
	if len(s) >= 2 {
		first, last := s[0], s[len(s)-1]
		if (first == '"' && last == '"') || (first == '\'' && last == '\'') || (first == '`' && last == '`') {
			s = strings.TrimSpace(s[1 : len(s)-1])
		}
	}
	// Collapse runs of blank lines so the body stays tidy.
	lines := strings.Split(s, "\n")
	kept := make([]string, 0, len(lines))
	for _, line := range lines {
		line = strings.TrimRight(line, " \t\r")
		if line == "" && len(kept) > 0 && kept[len(kept)-1] == "" {
			continue
		}
		kept = append(kept, line)
	}
	return strings.TrimSpace(strings.Join(kept, "\n"))
}

func shortError(stdout, stderr string, err error) string {
	for _, text := range []string{stdout, stderr} {
		for _, line := range strings.Split(ansiRE.ReplaceAllString(text, ""), "\n") {
			line = strings.TrimSpace(line)
			if line == "" {
				continue
			}
			if len(line) > maxErrorLen {
				line = line[:maxErrorLen] + "…"
			}
			return line
		}
	}
	return err.Error()
}

func repoRoot(path string) (string, error) {
	out, err := gitRead(path, "rev-parse", "--show-toplevel")
	root := strings.TrimSpace(out)
	if err != nil || root == "" {
		return "", errors.New("not a git repository")
	}
	return root, nil
}

func gitRead(dir string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), gitTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "git", append([]string{"--no-optional-locks"}, args...)...)
	cmd.Dir = dir
	var out bytes.Buffer
	cmd.Stdout = &out
	err := cmd.Run()
	return out.String(), err
}
