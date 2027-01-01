// Package tailnet asks the user's own Tailscale which computers they have and
// what this one is called there. Qterm has no part in the network itself: where
// Tailscale isn't installed, or is off, there is simply nothing to say.
package tailnet

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"slices"
	"strings"
	"time"
)

// askWithin is how long Tailscale gets to answer. It is asked on this computer,
// and is quick or not there.
const askWithin = 5 * time.Second

// ErrNotInstalled: there is no Tailscale here to ask.
var ErrNotInstalled = errors.New("Tailscale isn't installed on this computer.")

// Computer is one on the user's network.
type Computer struct {
	// Name is what the user knows it as: "devbox".
	Name string `json:"name"`
	// Address is its full name there, which finds it from anywhere: "devbox.tail1234.ts.net".
	Address string `json:"address"`
	// IP is its number there, "" when it has none.
	IP string `json:"ip"`
	// OS as Tailscale says it: "linux", "macOS", "windows", "iOS", "android".
	OS     string `json:"os"`
	Online bool   `json:"online"`
	// SSH: Tailscale itself lets people in over ssh there.
	SSH bool `json:"ssh"`
}

// Status is this computer's place on the network.
type Status struct {
	// On: it is signed in and connected.
	On bool
	// Login is who it is signed in as.
	Login string
	Self  Computer
	// Others are the user's own computers and the tagged ones (servers, which
	// belong to nobody), by name. What other people have is left out.
	Others []Computer
	// HTTPS: the network gives its computers certificates.
	HTTPS bool
	// Tagged: this computer belongs to a role there, and not to a person.
	Tagged bool
}

// wire is what `tailscale status --json` answers, as far as it is read.
type wire struct {
	BackendState string
	Self         *node
	Peer         map[string]*node
	User         map[string]struct{ LoginName string }
	CertDomains  []string
}

type node struct {
	HostName string
	DNSName  string
	// TailscaleIPs: the IPv4 one is first.
	TailscaleIPs []string
	OS           string
	UserID       json.Number
	Online       bool
	ShareeNode   bool
	Tags         []string
	SSHHostKeys  []string `json:"sshHostKeys"`
}

func (n node) computer() Computer {
	address := strings.TrimSuffix(n.DNSName, ".")
	name, _, _ := strings.Cut(address, ".")
	c := Computer{Name: cmp.Or(name, n.HostName), Address: address, OS: n.OS, Online: n.Online, SSH: len(n.SSHHostKeys) > 0}
	if len(n.TailscaleIPs) > 0 {
		c.IP = n.TailscaleIPs[0]
	}
	return c
}

// Read asks Tailscale how things stand. ErrNotInstalled when there is none.
func Read(ctx context.Context) (Status, error) {
	out, err := Run(ctx, "status", "--json")
	if err != nil {
		return Status{}, err
	}
	return parse(out)
}

func parse(out []byte) (Status, error) {
	var w wire
	if err := json.Unmarshal(out, &w); err != nil {
		return Status{}, errors.New("Tailscale answered something that can't be read.")
	}
	s := Status{On: w.BackendState == "Running", HTTPS: len(w.CertDomains) > 0}
	if w.Self == nil {
		return s, nil
	}
	s.Self, s.Login, s.Tagged = w.Self.computer(), w.User[w.Self.UserID.String()].LoginName, len(w.Self.Tags) > 0
	for _, n := range w.Peer {
		if n == nil || n.ShareeNode || n.DNSName == "" || n.UserID != w.Self.UserID && len(n.Tags) == 0 {
			continue
		}
		s.Others = append(s.Others, n.computer())
	}
	slices.SortFunc(s.Others, func(a, b Computer) int { return cmp.Or(cmp.Compare(a.Name, b.Name), cmp.Compare(a.Address, b.Address)) })
	return s, nil
}

// places are where its command is besides the PATH. The Mac app brings its own.
var places = []string{
	"/Applications/Tailscale.app/Contents/MacOS/Tailscale",
	"/opt/homebrew/bin/tailscale", "/usr/local/bin/tailscale", "/usr/bin/tailscale", "/usr/sbin/tailscale",
}

func command() string {
	if found, err := exec.LookPath("tailscale"); err == nil {
		return found
	}
	for _, at := range places {
		if st, err := os.Stat(at); err == nil && !st.IsDir() && st.Mode()&0o111 != 0 {
			return at
		}
	}
	return ""
}

// Run runs a command of Tailscale's own and gives what it printed. What went
// wrong is in its words.
func Run(ctx context.Context, args ...string) ([]byte, error) {
	bin := command()
	if bin == "" {
		return nil, ErrNotInstalled
	}
	ctx, cancel := context.WithTimeout(ctx, askWithin)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, args...)
	// The Mac app's binary is its command line only when told.
	cmd.Env = append(os.Environ(), "TAILSCALE_BE_CLI=1")
	cmd.WaitDelay = time.Second
	var out, said bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &said
	if err := cmd.Run(); err != nil {
		if ctx.Err() != nil {
			return nil, errors.New("Tailscale didn't answer.")
		}
		return nil, errors.New(cmp.Or(strings.TrimSpace(said.String()), strings.TrimSpace(out.String()), err.Error()))
	}
	return out.Bytes(), nil
}
