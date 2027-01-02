//go:build !windows

package pty

import (
	"os"
	"os/exec"

	"github.com/creack/pty"
)

type unixTerminal struct {
	cmd  *exec.Cmd
	ptmx *os.File
}

func startTerminal(argv []string, cwd string, env []string, size Size) (terminal, error) {
	cmd := exec.Command(argv[0], argv[1:]...)
	cmd.Dir = cwd
	cmd.Env = env
	ptmx, err := pty.StartWithSize(cmd, &pty.Winsize{Rows: size.Rows, Cols: size.Cols})
	if err != nil {
		return nil, err
	}
	return &unixTerminal{cmd: cmd, ptmx: ptmx}, nil
}

func (u *unixTerminal) Read(p []byte) (int, error)  { return u.ptmx.Read(p) }
func (u *unixTerminal) Write(p []byte) (int, error) { return u.ptmx.Write(p) }

func (u *unixTerminal) Resize(size Size) error {
	return pty.Setsize(u.ptmx, &pty.Winsize{Rows: size.Rows, Cols: size.Cols})
}

func (u *unixTerminal) Wait() int {
	err := u.cmd.Wait()
	if err == nil {
		return 0
	}
	if ee, ok := err.(*exec.ExitError); ok {
		return ee.ExitCode()
	}
	return 1
}

func (u *unixTerminal) Kill() { killSessionTree(u.cmd) }

func (u *unixTerminal) PID() int {
	if u.cmd == nil || u.cmd.Process == nil {
		return 0
	}
	return u.cmd.Process.Pid
}

func (u *unixTerminal) Close() error {
	if u.ptmx == nil {
		return nil
	}
	return u.ptmx.Close()
}
