package tailnet

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

const answer = `{"BackendState":"Running","CertDomains":["mac.tail1.ts.net"],
"Self":{"HostName":"Ada's Mac","DNSName":"mac.tail1.ts.net.","OS":"macOS","UserID":7,"Online":true},
"User":{"7":{"LoginName":"ada@example.com"},"8":{"LoginName":"bob@example.com"}},
"Peer":{
"a":{"HostName":"devbox","DNSName":"devbox.tail1.ts.net.","TailscaleIPs":["100.64.0.2","fd7a::2"],"OS":"linux","UserID":7,"Online":true,"sshHostKeys":["ssh-ed25519 x"]},
"b":{"HostName":"phone","DNSName":"phone.tail1.ts.net.","OS":"iOS","UserID":7},
"c":{"HostName":"bobs","DNSName":"bobs.tail1.ts.net.","OS":"linux","UserID":8,"Online":true},
"d":{"HostName":"build","DNSName":"build.tail1.ts.net.","OS":"linux","UserID":99,"Tags":["tag:ci"],"Online":true},
"e":{"HostName":"shared","DNSName":"","OS":"linux","UserID":7},
"f":{"HostName":"guest","DNSName":"guest.tail1.ts.net.","OS":"linux","UserID":7,"ShareeNode":true}}}`

func TestTheUsersOwnAndTaggedComputersAreListed(t *testing.T) {
	s, err := parse([]byte(answer))
	if err != nil {
		t.Fatal(err)
	}
	if !s.On || !s.HTTPS || s.Login != "ada@example.com" || s.Self.Address != "mac.tail1.ts.net" || s.Self.Name != "mac" {
		t.Errorf("this one: %+v", s)
	}
	want := []Computer{
		{Name: "build", Address: "build.tail1.ts.net", OS: "linux", Online: true},
		{Name: "devbox", Address: "devbox.tail1.ts.net", IP: "100.64.0.2", OS: "linux", Online: true, SSH: true},
		{Name: "phone", Address: "phone.tail1.ts.net", OS: "iOS"},
	}
	if len(s.Others) != len(want) {
		t.Fatalf("others: %+v", s.Others)
	}
	for i := range want {
		if s.Others[i] != want[i] {
			t.Errorf("%d: %+v, want %+v", i, s.Others[i], want[i])
		}
	}
}

func TestOneThatIsOffSaysNothingOfAnybody(t *testing.T) {
	s, err := parse([]byte(`{"BackendState":"NeedsLogin"}`))
	if err != nil || s.On || len(s.Others) > 0 {
		t.Errorf("%+v %v", s, err)
	}
	if _, err := parse([]byte("not json")); err == nil {
		t.Error("took what isn't an answer")
	}
}

func TestItsCommandIsAskedAndItsWordsAreGiven(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	was := places
	places = nil
	t.Cleanup(func() { places = was })
	if _, err := Read(context.Background()); !errors.Is(err, ErrNotInstalled) {
		t.Errorf("none here: %v", err)
	}
	script := "#!/bin/sh\n[ \"$1\" = status ] && echo '{\"BackendState\":\"Running\"}' && exit 0\necho 'access denied' >&2\nexit 1\n"
	if err := os.WriteFile(filepath.Join(dir, "tailscale"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	if s, err := Read(context.Background()); err != nil || !s.On {
		t.Errorf("asked: %+v %v", s, err)
	}
	if _, err := Run(context.Background(), "serve"); err == nil || err.Error() != "access denied" {
		t.Errorf("refused: %v", err)
	}
}
