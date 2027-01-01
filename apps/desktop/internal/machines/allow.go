package machines

import (
	"bytes"
	"cmp"
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"

	"github.com/creack/pty"
)

// Letting this computer in: what ssh-copy-id does, asked for in the app. The
// password is typed to the user's own ssh over a terminal made for it, as they
// would themselves. It is in no argument, environment or file on the way, where
// whatever else runs as the user could read it.

const passwordMax = 1000 // a terminal's line takes little more

var (
	passwordPrompt = regexp.MustCompile(`(?i)(password|passwort|mot de passe|contrase)[^\n]*:\s*$`)
	anyPrompt      = regexp.MustCompile(`[:?]\s*$`)
)

// allowScript adds the key it is given to those the machine lets in, once. Its
// file may end in the middle of a line.
const allowScript = `umask 077; IFS= read -r k && [ -n "$k" ] || exit 1
d="$HOME/.ssh"; f="$d/authorized_keys"; mkdir -p "$d" || exit 1
if ! grep -qxF "$k" "$f" 2>/dev/null; then
  if [ -s "$f" ] && [ -n "$(tail -c 1 "$f")" ]; then echo >> "$f"; fi
  printf '%s\n' "$k" >> "$f" || exit 1
fi
if command -v restorecon >/dev/null 2>&1; then restorecon -F "$d" "$f" 2>/dev/null; fi
exit 0`

// allow adds this computer's key on the machine, signing in with its password.
func (s shell) allow(ctx context.Context, address, password string) error {
	if password == "" || len(password) > passwordMax || strings.ContainsAny(password, "\r\n\x00") {
		return errors.New("Enter the password you use on that computer.")
	}
	key, err := s.publicKey(ctx, address)
	if err != nil {
		return err
	}
	answered, more, said, err := s.signIn(ctx, address, password, posix(allowScript), key+"\n")
	switch {
	case err == nil:
	case ctx.Err() != nil:
		return errors.New("The machine took too long to answer. Try again.")
	case more:
		return errors.New("That computer asks for more than a password, such as a code. Run \"ssh-copy-id " + address + "\" in a terminal instead.")
	case strings.Contains(said, "Permission denied") && answered:
		return errors.New("That password wasn't accepted.")
	case strings.Contains(said, "Permission denied"):
		return errors.New("That computer doesn't take passwords over SSH.")
	default:
		return explain(ctx, address, err, said)
	}
	// It may take the password and still not the key.
	if _, err := s.run(ctx, address, "exit 0", nil); err != nil {
		if r := (*Refused)(nil); errors.As(err, &r) && r.SignIn != "" {
			return errors.New("The password was right, but that computer still turns down this Mac's key. Signing in with keys may be off there.")
		}
		return err
	}
	return nil
}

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

// publicKey is the key ssh signs in to the machine with and nobody is asked to
// unlock. With no key at all, one is made where ssh looks for it.
func (s shell) publicKey(ctx context.Context, address string) (string, error) {
	out, err := exec.CommandContext(ctx, cmp.Or(s.program, "ssh"), append([]string{"-G"}, target(address)...)...).Output()
	home, err2 := os.UserHomeDir()
	if err != nil || err2 != nil {
		return "", errors.New("Couldn't read this Mac's SSH setup.")
	}
	usual := filepath.Join(home, ".ssh", "id_ed25519")
	var files []string
	onlyThese := false
	for line := range strings.Lines(string(out)) {
		name, value, _ := strings.Cut(strings.TrimSpace(line), " ")
		switch name {
		case "identityfile":
			if rest, ok := strings.CutPrefix(value, "~/"); ok {
				value = filepath.Join(home, rest)
			}
			files = append(files, value)
		case "identitiesonly":
			onlyThese = value == "yes"
		}
	}
	locked, usualIsLookedFor := "", false
	for _, f := range files {
		usualIsLookedFor = usualIsLookedFor || f == usual
		// One on a security key has to be touched each time.
		if _, err := os.Stat(f); err != nil || strings.HasSuffix(f, "_sk") {
			continue
		}
		if key, err := exec.CommandContext(ctx, "ssh-keygen", "-y", "-P", "", "-f", f).Output(); err == nil {
			return strings.TrimSpace(string(key)), nil
		}
		locked = cmp.Or(locked, f)
	}
	if !onlyThese {
		if held, err := exec.CommandContext(ctx, "ssh-add", "-L").Output(); err == nil {
			if key, _, _ := strings.Cut(strings.TrimSpace(string(held)), "\n"); key != "" {
				return key, nil
			}
		}
	}
	if locked != "" {
		return "", errors.New("This Mac's SSH key has a passphrase. Run \"ssh-add " + locked + "\" in a terminal, then try again.")
	}
	if !usualIsLookedFor {
		return "", errors.New("The SSH key set up for this machine isn't on this Mac.")
	}
	if err := os.MkdirAll(filepath.Dir(usual), 0o700); err != nil {
		return "", err
	}
	if err := exec.CommandContext(ctx, "ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", usual).Run(); err != nil {
		return "", errors.New("Couldn't make an SSH key on this Mac.")
	}
	key, err := os.ReadFile(usual + ".pub")
	return strings.TrimSpace(string(key)), err
}
