package commitmsg

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestCleanOutput(t *testing.T) {
	cases := map[string]string{
		"feat(git): add things\n":               "feat(git): add things",
		"```\nfix: a bug\n```":                  "fix: a bug",
		"```text\nfix: a bug\n\nbody line\n```": "fix: a bug\n\nbody line",
		"\"chore: quote\"":                      "chore: quote",
		"Commit message: feat: lead-in":         "feat: lead-in",
		"\x1b[32mfeat: colour\x1b[0m":           "feat: colour",
		"feat: subject\n\n\n\nbody":             "feat: subject\n\nbody",
		"   ":                                   "",
	}
	for in, want := range cases {
		if got := cleanOutput(in); got != want {
			t.Errorf("cleanOutput(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestTruncateDiff(t *testing.T) {
	diff := strings.Repeat("line\n", 100)
	got := truncateDiff(diff, 52)
	if !strings.HasSuffix(got, "[diff truncated]\n") || strings.Count(got, "line\n") != 10 {
		t.Fatalf("truncate: %q", got)
	}
	if truncateDiff("short\n", 100) != "short\n" {
		t.Fatal("short diff changed")
	}
}

func TestChoosePrefersDefaultThenOrder(t *testing.T) {
	installed := map[string]bool{"codex": true, "cursor-agent": true}
	lookPath = func(bins []string) (string, bool) {
		for _, b := range bins {
			if installed[b] {
				return "/bin/" + b, true
			}
		}
		return "", false
	}
	defer func() { lookPath = defaultLookPath }()

	if p, ok := choose("cursor"); !ok || p.id != "cursor" {
		t.Fatalf("preferred: %+v", p)
	}
	if p, ok := choose("claude"); !ok || p.id != "codex" {
		t.Fatalf("fallback: %+v", p)
	}
	if p, ok := choose(""); !ok || p.id != "codex" {
		t.Fatalf("no default: %+v", p)
	}
	installed = map[string]bool{}
	if _, ok := choose("claude"); ok {
		t.Fatal("picked a missing CLI")
	}
}

func repo(t *testing.T) string {
	t.Helper()
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git not installed")
	}
	dir := t.TempDir()
	for _, args := range [][]string{
		{"init", "-b", "main"},
		{"config", "user.email", "t@t"},
		{"config", "user.name", "t"},
	} {
		cmd := exec.Command("git", args...)
		cmd.Dir = dir
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v %s", args, err, out)
		}
	}
	return dir
}

// fakeAgent installs a script as the claude CLI and points lookPath at it.
func fakeAgent(t *testing.T, script string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("shell script agent")
	}
	bin := filepath.Join(t.TempDir(), "claude")
	if err := os.WriteFile(bin, []byte("#!/bin/sh\n"+script), 0o755); err != nil {
		t.Fatal(err)
	}
	lookPath = func(bins []string) (string, bool) {
		if bins[0] == "claude" {
			return bin, true
		}
		return "", false
	}
	t.Cleanup(func() { lookPath = defaultLookPath })
}

func TestGenerateRunsAgentOnStagedDiff(t *testing.T) {
	dir := repo(t)
	if err := os.WriteFile(filepath.Join(dir, "hello.go"), []byte("package hello\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	fakeAgent(t, `cat > "$(dirname "$0")/prompt.txt"; printf '%s\n' '`+"```"+`' 'feat(hello): add package' '`+"```"+`'`)

	if r := Generate(dir, Choice{Agent: "claude"}, nil); r.OK || !strings.Contains(r.Error, "Stage") {
		t.Fatalf("nothing staged: %+v", r)
	}
	cmd := exec.Command("git", "add", "hello.go")
	cmd.Dir = dir
	if err := cmd.Run(); err != nil {
		t.Fatal(err)
	}
	r := Generate(dir, Choice{Agent: "claude"}, nil)
	if !r.OK || r.Message != "feat(hello): add package" || r.Agent != "Claude Code" {
		t.Fatalf("generate: %+v", r)
	}
}

func TestGenerateReportsAgentFailure(t *testing.T) {
	dir := repo(t)
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("a\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command("git", "add", "a.txt")
	cmd.Dir = dir
	if err := cmd.Run(); err != nil {
		t.Fatal(err)
	}
	fakeAgent(t, "cat >/dev/null; echo 'Not logged in'; exit 1")
	r := Generate(dir, Choice{Agent: ""}, nil)
	if r.OK || r.Error != "Claude Code: Not logged in" {
		t.Fatalf("failure: %+v", r)
	}
}

func TestGenerateFallsBackWithoutAgent(t *testing.T) {
	dir := repo(t)
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("a\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command("git", "add", "a.txt")
	cmd.Dir = dir
	if err := cmd.Run(); err != nil {
		t.Fatal(err)
	}
	lookPath = func([]string) (string, bool) { return "", false }
	defer func() { lookPath = defaultLookPath }()
	r := Generate(dir, Choice{Agent: ""}, nil)
	if !r.OK || !strings.Contains(r.Message, "a.txt") || r.Agent != "" {
		t.Fatalf("fallback: %+v", r)
	}
}

func TestTheModelPickedIsTheOneThatWrites(t *testing.T) {
	agent := func(id string) pick {
		for _, r := range runners {
			if r.id == id {
				return pick{runner: r}
			}
		}
		t.Fatalf("no %s", id)
		return pick{}
	}
	has := func(args []string, want ...string) bool {
		return strings.Contains(strings.Join(args, " "), strings.Join(want, " "))
	}
	if args, _ := (Choice{}).argv(agent("claude"), "p", ""); !has(args, "--model haiku") {
		t.Errorf("left to itself: %v", args)
	}
	picked := Choice{Agent: "claude", Model: "sonnet", Effort: "low"}
	if args, _ := picked.argv(agent("claude"), "p", ""); !has(args, "--model sonnet --effort low") || has(args, "haiku") {
		t.Errorf("picked: %v", args)
	}
	// Standing in for it, another agent knows nothing of that model.
	if args, _ := picked.argv(agent("codex"), "p", ""); has(args, "sonnet") {
		t.Errorf("stand-in: %v", args)
	}
	if args, _ := (Choice{Agent: "codex", Model: "gpt-x", Effort: "low"}).argv(agent("codex"), "p", "f"); !has(args, `-c model="gpt-x" -c model_reasoning_effort="low"`) {
		t.Errorf("codex: %v", args)
	}
	for _, r := range runners {
		if r.on == nil {
			t.Errorf("%s has no way to be given a model", r.id)
		}
	}
}
