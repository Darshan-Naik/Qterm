package sharedmcp

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"qterm/internal/agentcli/core"
)

// script writes a command, and returns where.
func script(t *testing.T, text string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "server")
	if err := os.WriteFile(path, []byte("#!/bin/sh\n"+text), 0o755); err != nil {
		t.Fatal(err)
	}
	return path
}

// started runs a shared server as an agent does.
func started(t *testing.T, s *Store, id string) (*exec.Cmd, *agent) {
	t.Helper()
	cmd := exec.Command(os.Args[0], Command, id)
	cmd.Dir = t.TempDir()
	cmd.Env = append(os.Environ(), EnvDataDir+"="+filepath.Dir(s.dir), "QTERM_BRIDGE_TOKEN=the-app")
	in, _ := cmd.StdinPipe()
	out, _ := cmd.StdoutPipe()
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cmd.Process.Kill(); _ = cmd.Wait() })
	return cmd, newAgent(t, in, out)
}

func alive(pid int) bool { return syscall.Kill(pid, 0) == nil }

const echoServer = `
while read -r line; do
  id=$(printf '%s' "$line" | sed -n 's/.*"id":\([0-9]*\).*/\1/p')
  case "$line" in
  *'"initialize"'*) echo "{\"jsonrpc\":\"2.0\",\"id\":$id,\"result\":{\"protocolVersion\":\"2025-11-25\",\"serverInfo\":{\"name\":\"$NAME $1 ${QTERM_BRIDGE_TOKEN:-none}\"}}}" ;;
  *tools/list*) echo "{\"jsonrpc\":\"2.0\",\"id\":$id,\"result\":{\"tools\":[{\"name\":\"echo\"}]}}" ;;
  esac
done
exit 7
`

func TestACommandIsRunAsItIs(t *testing.T) {
	t.Setenv("WHO", "world")
	s := testStore(t)
	server := share(t, s, "Echo", core.MCPServer{Command: script(t, echoServer), Args: []string{"${WHO}"}, Env: map[string]string{"NAME": "hello"}})
	cmd, a := started(t, s, server.ID)
	if got := a.hello(); !strings.Contains(string(got.Result), "hello world none") {
		t.Fatalf("answered %s", got.raw)
	}
	a.in.Close()
	if err := cmd.Wait(); cmd.ProcessState.ExitCode() != 7 {
		t.Fatalf("ended with %v", err)
	}
	if check, _ := s.Ask(t.Context(), server); check.Status != StatusConnected || len(check.Tools) != 1 || check.Tools[0].Name != "echo" {
		t.Fatalf("check = %+v", check)
	}
}

// One that starts the real server as a child, and neither listens.
const stubborn = `
trap '' TERM
( trap '' TERM; echo "$$" >/dev/null; sleep 300 ) &
echo "{\"jsonrpc\":\"2.0\",\"method\":\"pids\",\"params\":[$$,$!]}"
sleep 300
sleep 300
`

func TestNothingIsLeftBehindWhenTheAgentGoes(t *testing.T) {
	for name, leave := range map[string]func(*exec.Cmd, *agent){
		"closing its end":  func(_ *exec.Cmd, a *agent) { a.in.Close() },
		"asking it to end": func(cmd *exec.Cmd, _ *agent) { _ = cmd.Process.Signal(syscall.SIGTERM) },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			s := testStore(t)
			cmd, a := started(t, s, share(t, s, "Stubborn", core.MCPServer{Command: script(t, stubborn)}).ID)
			var pids []int
			for _, pid := range strings.Split(strings.Trim(string(a.next().Params), "[]"), ",") {
				n, err := strconv.Atoi(pid)
				if err != nil || !alive(n) {
					t.Fatalf("pid %q: %v", pid, err)
				}
				pids = append(pids, n)
			}
			leave(cmd, a)
			waitFor(t, "them to end", func() bool { return !alive(pids[0]) && !alive(pids[1]) })
		})
	}
}

// However this process goes, the command's input ends with it.
func TestACommandOutlivesNoKilledProcess(t *testing.T) {
	s := testStore(t)
	cmd, a := started(t, s, share(t, s, "Reader", core.MCPServer{Command: script(t, `echo "{\"jsonrpc\":\"2.0\",\"method\":\"pids\",\"params\":[$$]}"; cat >/dev/null`)}).ID)
	pid, err := strconv.Atoi(strings.Trim(string(a.next().Params), "[]"))
	if err != nil {
		t.Fatal(err)
	}
	_ = cmd.Process.Kill()
	waitFor(t, "it to end", func() bool { return !alive(pid) })
}

func TestWhyACommandDidntStart(t *testing.T) {
	s := testStore(t)
	missing := share(t, s, "Missing", core.MCPServer{Command: "no-such-command-here"})
	_, a := started(t, s, missing.ID)
	if got := a.hello(); !strings.Contains(string(got.Error), "isn’t installed") {
		t.Fatalf("answered %s", got.raw)
	}
	if check, _ := s.Ask(t.Context(), missing); check.Status != StatusFailed || !strings.Contains(check.Detail, "isn’t installed") {
		t.Fatalf("check = %+v", check)
	}
	broken := share(t, s, "Broken", core.MCPServer{Command: script(t, "echo \"no good: $KEY\" >&2; exit 1"), Env: map[string]string{"KEY": "the-secret-key"}})
	if check, _ := s.Ask(t.Context(), broken); check.Status != StatusFailed || check.Detail != "no good: •••" {
		t.Fatalf("check = %+v", check)
	}
	cmd := exec.Command(os.Args[0], Command, broken.ID)
	cmd.Dir = t.TempDir()
	cmd.Env = append(os.Environ(), EnvDataDir+"="+filepath.Dir(s.dir))
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	_ = cmd.Run()
	if got := stderr.String(); strings.Contains(got, "the-secret-key") || !strings.Contains(got, "no good: •••") {
		t.Fatalf("agent stderr leaked secret: %q", got)
	}
	_, a = started(t, s, "nobody")
	if got := a.hello(); !strings.Contains(string(got.Error), "any more") {
		t.Fatalf("answered %s", got.raw)
	}
}

func TestACheckTakesOnlySoLong(t *testing.T) {
	s := testStore(t)
	server := share(t, s, "Quiet", core.MCPServer{Command: script(t, "exec sleep 300")})
	was := checkWithin
	checkWithin = time.Second
	defer func() { checkWithin = was }()
	began := time.Now()
	check, _ := s.Ask(t.Context(), server)
	if check.Status != StatusFailed || !strings.Contains(check.Detail, "didn’t answer within 1 seconds") || time.Since(began) > 5*time.Second {
		t.Fatalf("check = %+v after %v", check, time.Since(began))
	}
}
