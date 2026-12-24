//go:build !windows

package shellint

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/creack/pty"

	"qterm/internal/osc133"
)

// runShell types lines into a real shell whose home is home, and returns all
// it printed.
func runShell(t *testing.T, shell, home string, env []string, lines ...string) []byte {
	t.Helper()
	if _, err := os.Stat(shell); err != nil {
		t.Skipf("no %s here", shell)
	}
	integ := filepath.Join(home, "integ")
	if err := Install(integ); err != nil {
		t.Fatal(err)
	}
	t.Setenv("ZDOTDIR", "")
	args, extra := Wrap(shell, integ, home)
	cmd := exec.Command(shell, args...)
	cmd.Dir = home
	cmd.Env = append([]string{"HOME=" + home, "PATH=/usr/bin:/bin:/usr/sbin:/sbin", "TERM=xterm-256color"}, append(env, extra...)...)
	tty, err := pty.StartWithSize(cmd, &pty.Winsize{Rows: 24, Cols: 200})
	if err != nil {
		t.Fatal(err)
	}
	defer tty.Close()
	defer time.AfterFunc(15*time.Second, func() { _ = cmd.Process.Kill() }).Stop()

	var out bytes.Buffer
	done := make(chan struct{})
	prompts := make(chan struct{}, 64)
	go func() {
		defer close(done)
		buf := make([]byte, 4096)
		for {
			n, err := tty.Read(buf)
			for range bytes.Count(buf[:n], []byte("133;A\x07")) {
				prompts <- struct{}{}
			}
			out.Write(buf[:n])
			if err != nil {
				return
			}
		}
	}()
	for _, line := range append(lines, "exit") {
		select {
		case <-prompts:
		case <-done:
			t.Fatalf("shell ended early:\n%q", out.String())
		}
		_, _ = tty.WriteString(line + "\r")
	}
	_ = cmd.Wait()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		_ = tty.Close()
		<-done
	}
	return out.Bytes()
}

func write(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

// commands is the exit code of each command the marks describe, checking that
// each has one start and one end.
func commands(t *testing.T, out []byte) []int {
	t.Helper()
	var p osc133.Parser
	_, events := p.Feed(out)
	codes := []int{}
	running := false
	for _, ev := range events {
		switch ev.Kind {
		case osc133.KindOutputStart:
			if running {
				t.Errorf("a command started inside another: %q", out)
			}
			running = true
		case osc133.KindCommandEnd:
			if running {
				codes = append(codes, ev.ExitCode)
			}
			running = false
		}
	}
	return codes
}

func value(out []byte, name string) string {
	m := regexp.MustCompile(name+`=\[([^\]]*)\]`).FindAllSubmatch(out, -1)
	for i := len(m) - 1; i >= 0; i-- {
		if v := string(m[i][1]); !strings.Contains(v, "$") {
			return v
		}
	}
	return "<not printed>"
}

func TestZshReadsTheUsersOwnFiles(t *testing.T) {
	home := t.TempDir()
	write(t, filepath.Join(home, ".zshenv"), "ORDER=env\n")
	write(t, filepath.Join(home, ".zprofile"), "ORDER=$ORDER,profile\n")
	write(t, filepath.Join(home, ".zshrc"), "ORDER=$ORDER,rc\nPS1='$ '\n")
	write(t, filepath.Join(home, ".zlogin"), "ORDER=$ORDER,login\n")
	out := runShell(t, "/bin/zsh", home, nil,
		`echo "order=[$ORDER] hist=[$HISTFILE] zdot=[${ZDOTDIR-unset}] left=[$QTERM_SHELLINT$QTERM_USER_ZDOTDIR]"`, "false", "true")
	if got := value(out, "order"); got != "env,profile,rc,login" {
		t.Errorf("startup files ran as %q", got)
	}
	if got, want := value(out, "hist"), filepath.Join(home, ".zsh_history"); got != want {
		t.Errorf("history in %q, want %q", got, want)
	}
	if got := value(out, "zdot"); got != "unset" {
		t.Errorf("ZDOTDIR left as %q", got)
	}
	if got := value(out, "left"); got != "" {
		t.Errorf("our variables leaked: %q", got)
	}
	if got := commands(t, out); len(got) < 3 || got[0] != 0 || got[1] != 1 || got[2] != 0 {
		t.Errorf("exit codes %v", got)
	}
}

func TestZshFollowsAMovedZdotdir(t *testing.T) {
	home := t.TempDir()
	write(t, filepath.Join(home, ".zshenv"), "export ZDOTDIR=$HOME/.config/zsh\n")
	write(t, filepath.Join(home, ".config/zsh/.zshrc"), "FROM=moved\nPS1='$ '\n")
	out := runShell(t, "/bin/zsh", home, nil, `echo "from=[$FROM] zdot=[$ZDOTDIR] hist=[$HISTFILE]"`)
	want := filepath.Join(home, ".config/zsh")
	if value(out, "from") != "moved" || value(out, "zdot") != want || value(out, "hist") != filepath.Join(want, ".zsh_history") {
		t.Errorf("moved ZDOTDIR not followed:\n%q", out)
	}
	if len(commands(t, out)) == 0 {
		t.Error("no marks with a moved ZDOTDIR")
	}
}

func TestBashMarksOnlyTheUsersCommands(t *testing.T) {
	home := t.TempDir()
	write(t, filepath.Join(home, ".bash_profile"), "FROM=profile\n. ~/.bashrc\n")
	write(t, filepath.Join(home, ".bashrc"), "FROM=$FROM,rc\nPS1='$ '\nPROMPT_COMMAND='SEEN=$?; true;'\n")
	out := runShell(t, "/bin/bash", home, []string{"BASH_SILENCE_DEPRECATION_WARNING=1"},
		`sh -c 'exit 3'`, `echo "seen=[$SEEN] from=[$FROM]"`, "", "false | true")
	if got := value(out, "seen"); got != "3" {
		t.Errorf("the user's prompt command saw status %q", got)
	}
	if got := value(out, "from"); got != "profile,rc" {
		t.Errorf("startup files: %q", got)
	}
	got := commands(t, out)
	if len(got) < 3 || got[0] != 3 || got[1] != 0 || got[2] != 0 {
		t.Errorf("exit codes %v in\n%q", got, out)
	}
}
