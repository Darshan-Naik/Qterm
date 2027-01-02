//go:build !windows

package machines

import (
	"bytes"
	"context"
	"os"
	"strings"
	"syscall"

	"github.com/creack/pty"
)

// signIn runs a command on the machine, giving the password when asked for it.
// more is set when it asked for something else.
func (s shell) signIn(ctx context.Context, address, password, remote, in string) (answered, more bool, said string, err error) {
	ctx, stop := context.WithCancel(ctx)
	defer stop()
	cmd := s.asking(ctx, address, remote,
		"-o", "BatchMode=no", "-o", "PubkeyAuthentication=no",
		"-o", "PreferredAuthentications=keyboard-interactive,password", "-o", "NumberOfPasswordPrompts=1",
		// One that is open already would be signed in some other way.
		"-o", "ControlMaster=no", "-o", "ControlPath=none")
	ours, theirs, err := pty.Open()
	if err != nil {
		return false, false, "", err
	}
	defer ours.Close()
	errs := &tail{}
	cmd.Stdin, cmd.Stderr = strings.NewReader(in), errs
	// ssh asks on the terminal it belongs to, whatever it reads and writes.
	cmd.ExtraFiles = []*os.File{theirs}
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true, Setctty: true, Ctty: 3}
	cmd.Env = append(os.Environ(), "SSH_ASKPASS_REQUIRE=never", "LC_ALL=C")
	err = cmd.Start()
	_ = theirs.Close()
	if err != nil {
		return false, false, "", err
	}
	asked := make(chan struct{})
	go func() {
		defer close(asked)
		var line []byte
		buf := make([]byte, 1024)
		for {
			n, err := ours.Read(buf)
			line = append(line, buf[:n]...)
			if i := bytes.LastIndexByte(line, '\n'); i >= 0 {
				line = line[i+1:]
			}
			switch {
			case !answered && passwordPrompt.Match(line):
				answered, line = true, nil
				if _, err := ours.WriteString(password + "\n"); err != nil {
					return
				}
			case answered && passwordPrompt.Match(line):
				// Asked again: it was wrong.
				stop()
				return
			case anyPrompt.Match(line):
				more = true
				stop()
				return
			}
			if err != nil {
				return
			}
		}
	}()
	err = cmd.Wait()
	_ = ours.Close()
	<-asked
	said = errs.String()
	if err != nil && answered && !more && !strings.Contains(said, "Permission denied") && ctx.Err() != nil {
		said += "\nPermission denied"
	}
	return answered, more, said, err
}
