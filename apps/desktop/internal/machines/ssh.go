package machines

import (
	"bytes"
	"cmp"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Everything goes through the user's own ssh, so their config, keys, agent,
// jump hosts and known hosts all count, and there is no sign-in to keep here.

func itoa(i int) string { return strconv.Itoa(i) }

const connectTimeout = 15

// remoteDir is where the host lives on a machine, under its home.
const remoteDir = ".qterm"

// addressForm is user@host, a host or an alias, with a port if need be. What
// starts with "-" would be an option to ssh.
var addressForm = regexp.MustCompile(`^(?:[A-Za-z0-9_][A-Za-z0-9_.\-]*@)?(?:[A-Za-z0-9_][A-Za-z0-9_.\-]*|\[[0-9A-Fa-f:.]+\])(?::\d{1,5})?$`)

// CheckAddress says what is wrong with an address, nil when it can be used.
func CheckAddress(address string) error {
	if !addressForm.MatchString(address) {
		return errors.New("Enter a host from your SSH config, or user@host.")
	}
	return nil
}

// target is the address as ssh takes it: the port goes apart.
func target(address string) (args []string) {
	host := address
	if i := strings.LastIndexByte(address, ':'); i > 0 && !strings.HasSuffix(address, "]") {
		if port, err := strconv.Atoi(address[i+1:]); err == nil {
			host = address[:i]
			args = append(args, "-p", strconv.Itoa(port))
		}
	}
	user, name, hasUser := strings.Cut(host, "@")
	if !hasUser {
		user, name = "", host
	}
	name = strings.Trim(name, "[]")
	if user != "" {
		name = user + "@" + name
	}
	return append(args, "--", name)
}

type shell struct {
	// program is ssh, unless a test says otherwise.
	program string
	// apps are where the app itself may be on a machine, as its shell writes it.
	apps []string
}

// appPlaces are where Qterm desktop may be installed on a Mac or Linux computer.
var appPlaces = []string{
	"/Applications/Qterm.app",
	"$HOME/Applications/Qterm.app",
	"$HOME/.local/share/qterm",
	"/opt/qterm",
}

// HostProgram is where the host is under a home folder.
func HostProgram(home string) string { return filepath.Join(home, remoteDir, "qterm-host") }

func (s shell) command(ctx context.Context, address, remote string, extra ...string) *exec.Cmd {
	// Nobody is there to answer ssh. Of an option said twice, it takes the first.
	return s.asking(ctx, address, remote, append([]string{"-o", "BatchMode=yes"}, extra...)...)
}

// holding is an ssh that only keeps the connection, for a port to be led over it
// by way of socket (see lead). A port named here would bring every forward of
// the user's config along, and take their places.
func (s shell) holding(ctx context.Context, address, socket string) *exec.Cmd {
	cmd := s.command(ctx, address, "", "-N", "-M", "-S", socket, "-o", "ControlPersist=no")
	cmd.Args = cmd.Args[:len(cmd.Args)-1] // nothing to run there
	return cmd
}

// lead has a port here go to one on the machine, over a connection held open.
// Only this computer can reach it, on both loopback addresses.
func (s shell) lead(ctx context.Context, socket string, local, port int) *exec.Cmd {
	// Without the user's config, whose forwards it would ask for as well.
	return exec.CommandContext(ctx, cmp.Or(s.program, "ssh"), "-F", "none", "-S", socket, "-O", "forward",
		"-L", fmt.Sprintf("localhost:%d:localhost:%d", local, port), "machine")
}

// asking is command for an ssh that may ask things (see allow).
func (s shell) asking(ctx context.Context, address, remote string, extra ...string) *exec.Cmd {
	args := []string{
		"-T", "-a", "-x",
		"-o", "ConnectTimeout=" + strconv.Itoa(connectTimeout),
		"-o", "ServerAliveInterval=15",
		"-o", "ServerAliveCountMax=3",
		// What a config sets up for the user's own sessions isn't for these.
		"-o", "ClearAllForwardings=yes",
		"-o", "PermitLocalCommand=no",
		"-o", "RemoteCommand=none",
	}
	if s.trustsNewHosts(ctx, address) {
		args = append(args, "-o", "StrictHostKeyChecking=accept-new")
	}
	args = append(args, extra...)
	args = append(args, target(address)...)
	args = append(args, remote)
	return exec.CommandContext(ctx, cmp.Or(s.program, "ssh"), args...)
}

// trustsNewHosts reports whether ssh would ask about a machine it hasn't met.
// There is nobody to ask here, so it is remembered as first seen, which adding
// it was the word for. A config that says otherwise is left to decide, and a
// key that has changed is refused either way.
func (s shell) trustsNewHosts(ctx context.Context, address string) bool {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, cmp.Or(s.program, "ssh"), append([]string{"-G"}, target(address)...)...).Output()
	return err == nil && regexp.MustCompile(`(?m)^stricthostkeychecking ask$`).Match(out)
}

// posix runs a script under sh, whatever shell the user logs in to.
func posix(script string) string {
	return "sh -c '" + strings.ReplaceAll(script, "'", `'\''`) + "'"
}

// run runs a script to its end and gives what it printed.
func (s shell) run(ctx context.Context, address, script string, in io.Reader, extra ...string) (string, error) {
	cmd := s.command(ctx, address, posix(script), extra...)
	cmd.Stdin = in
	var out bytes.Buffer
	errs := &tail{}
	cmd.Stdout, cmd.Stderr = &out, errs
	if err := cmd.Run(); err != nil {
		return out.String(), explain(ctx, address, err, errs.String())
	}
	return out.String(), nil
}

// stream is a running ssh, as the bytes to and from it.
type stream struct {
	io.Reader
	in    io.WriteCloser
	cmd   *exec.Cmd
	errs  *tail
	close sync.Once
	ended chan struct{}
	err   error
}

func (s *stream) Write(p []byte) (int, error) { return s.in.Write(p) }

func (s *stream) Close() error {
	s.close.Do(func() {
		_ = s.in.Close()
		_ = s.cmd.Process.Kill()
	})
	return nil
}

// notInstalled is how attachScript ends when there is no host to start.
const notInstalled = 97

// tooOld is how it ends when the app there is from before it could be attached to.
const tooOld = 98

// attachScript finds what answers on a machine. A host that is running goes
// first, as it has sessions; else the app, if that computer has it; else the
// host. The file "attach" in the app says that it knows how: one without would
// take the word for a folder, and open.
func (s shell) attachScript() string {
	var b strings.Builder
	fmt.Fprintf(&b, `h="$HOME/%s/qterm-host"; [ -x "$h" ] && "$h" running && exec "$h" attach; `, remoteDir)
	for _, app := range s.apps {
		if strings.HasSuffix(app, ".app") {
			fmt.Fprintf(&b, `a="%s"; if [ -x "$a/Contents/MacOS/q-term" ]; then [ -f "$a/Contents/Resources/attach" ] || exit %d; exec "$a/Contents/MacOS/q-term" attach; fi; `, app, tooOld)
		} else {
			fmt.Fprintf(&b, `a="%s"; if [ -x "$a/q-term" ]; then [ -f "$a/attach" ] || exit %d; exec "$a/q-term" attach; fi; `, app, tooOld)
		}
	}
	fmt.Fprintf(&b, `[ -x "$h" ] || exit %d; exec "$h" attach`, notInstalled)
	return b.String()
}

// attach opens the way to what answers on the machine.
func (s shell) attach(address string) (*stream, error) {
	script := s.attachScript()
	cmd := s.command(context.Background(), address, posix(script))
	in, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	out, w := io.Pipe()
	st := &stream{Reader: out, in: in, cmd: cmd, errs: &tail{}, ended: make(chan struct{})}
	cmd.Stdout, cmd.Stderr = w, st.errs
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	go func() {
		st.err = cmd.Wait()
		close(st.ended)
		_ = w.CloseWithError(io.EOF)
	}()
	return st, nil
}

// errNoHost is a machine without the host on it yet.
var errNoHost = errors.New("no host on the machine")

// why is what ended a stream that never got to talking.
func (s *stream) why(address string) error {
	select {
	case <-s.ended:
	case <-time.After(3 * time.Second):
		return nil
	}
	var exit *exec.ExitError
	if errors.As(s.err, &exit) && exit.ExitCode() == notInstalled {
		return errNoHost
	}
	if exit != nil && exit.ExitCode() == tooOld {
		return &Refused{Message: "The Qterm on that computer is too old to connect to. Update it there, then connect again."}
	}
	if s.err == nil {
		return nil
	}
	return explain(context.Background(), address, s.err, s.errs.String())
}

// Refused is a failure that trying again won't mend: the user has to.
type Refused struct {
	Message string
	// SignIn is set when the machine doesn't know this computer yet, and is how
	// it can be let in.
	SignIn SignIn
	// Login is who the machine was asked for, as user@host.
	Login string
}

// SignIn is a way to be let in by a machine.
type SignIn string

const (
	// ByPassword: with the password there, this computer's key can be added.
	ByPassword SignIn = "password"
	// ByKey: the machine takes nothing but keys, so somebody who is on it has to.
	ByKey SignIn = "key"
)

// denied is ssh's word for it, with who was asked for and what would do.
var denied = regexp.MustCompile(`(?m)^(?:(\S+@\S+): )?Permission denied \(([^)]*)\)`)

func notLetIn(said string) *Refused {
	r := &Refused{Message: "It doesn't know this Mac yet, and only takes SSH keys.", SignIn: ByKey}
	m := denied.FindStringSubmatch(said)
	if m == nil {
		return r
	}
	r.Login = m[1]
	if strings.Contains(m[2], "password") || strings.Contains(m[2], "keyboard-interactive") {
		r.Message, r.SignIn = "It doesn't know this Mac yet. Its password lets this Mac in.", ByPassword
	}
	return r
}

func (r *Refused) Error() string { return r.Message }

// explain says what ssh's words mean for the user.
func explain(ctx context.Context, address string, err error, said string) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	has := func(words ...string) bool {
		return slices.ContainsFunc(words, func(w string) bool { return strings.Contains(said, w) })
	}
	switch {
	case has("REMOTE HOST IDENTIFICATION HAS CHANGED", "Host key verification failed"):
		return &Refused{Message: "This machine's identity isn't the one SSH knows. If you rebuilt it, connect to it once in a terminal and accept it."}
	case has("Permission denied", "Too many authentication failures"):
		return notLetIn(said)
	case has("Could not resolve hostname"):
		return errors.New("There is no machine by that address.")
	case has("Connection refused"):
		return errors.New("The machine is there, but isn't accepting SSH.")
	case has("timed out", "No route to host", "Network is unreachable", "Host is down"):
		return errors.New("The machine isn't answering. It may be off or asleep.")
	}
	if line := lastLine(said); line != "" {
		return errors.New(line)
	}
	return err
}

func lastLine(s string) string {
	lines := strings.Split(strings.TrimSpace(s), "\n")
	return strings.TrimSpace(lines[len(lines)-1])
}

// tail keeps the end of what ssh says.
type tail struct {
	mu  sync.Mutex
	buf []byte
}

func (t *tail) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.buf = append(t.buf, p...)
	if len(t.buf) > 8<<10 {
		t.buf = append([]byte(nil), t.buf[len(t.buf)-4<<10:]...)
	}
	return len(p), nil
}

func (t *tail) String() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return string(t.buf)
}

// KnownHost is an alias in the user's SSH config.
type KnownHost struct {
	Alias string
	// Host is the computer it stands for, as far as the config says by name.
	Host string
}

// KnownHosts are the aliases in the user's SSH config, to pick one from.
func KnownHosts() []KnownHost {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	dir := filepath.Join(home, ".ssh")
	var out []KnownHost
	readAliases(filepath.Join(dir, "config"), dir, 0, &out)
	for i := range out {
		out[i].Host = cmp.Or(strings.ReplaceAll(out[i].Host, "%h", out[i].Alias), out[i].Alias)
	}
	return out
}

func readAliases(path, dir string, depth int, out *[]KnownHost) {
	raw, err := os.ReadFile(path)
	if err != nil || depth > 4 {
		return
	}
	// Whom the lines being read are about.
	var about []string
	for line := range strings.Lines(string(raw)) {
		words := strings.Fields(strings.Replace(line, "=", " ", 1))
		if len(words) < 2 {
			continue
		}
		switch strings.ToLower(words[0]) {
		case "host":
			about = words[1:]
			for _, alias := range about {
				known := slices.ContainsFunc(*out, func(h KnownHost) bool { return h.Alias == alias })
				if !known && !strings.ContainsAny(alias, "*?!") && CheckAddress(alias) == nil {
					*out = append(*out, KnownHost{Alias: alias})
				}
			}
		case "match":
			about = nil
		case "hostname":
			for i, h := range *out {
				// Of one said twice, ssh takes the first.
				if h.Host == "" && slices.Contains(about, h.Alias) {
					(*out)[i].Host = words[1]
				}
			}
		case "include":
			for _, at := range words[1:] {
				if rest, ok := strings.CutPrefix(at, "~/"); ok {
					at = filepath.Join(filepath.Dir(dir), rest)
				} else if !filepath.IsAbs(at) {
					at = filepath.Join(dir, at)
				}
				files, _ := filepath.Glob(at)
				for _, f := range files {
					readAliases(f, dir, depth+1, out)
				}
			}
		}
	}
}
