package machines

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"qterm/internal/tailnet"
)

func namesOf(computers []tailnet.Computer) []string {
	out := []string{}
	for _, c := range computers {
		out = append(out, c.Name)
	}
	return out
}

func onNetwork(name, system, ip string, online bool) tailnet.Computer {
	return tailnet.Computer{Name: name, Address: name + ".tail1.ts.net", IP: ip, OS: system, Online: online}
}

func TestOnlyWhatCouldBeAddedIsSuggested(t *testing.T) {
	network := []tailnet.Computer{
		onNetwork("attic", "linux", "100.64.0.1", false), onNetwork("devbox", "linux", "100.64.0.2", true),
		onNetwork("mini", "macOS", "100.64.0.3", true), onNetwork("phone", "iOS", "100.64.0.4", true),
		onNetwork("pixel", "android", "100.64.0.5", true), onNetwork("tv", "tvOS", "100.64.0.6", true),
		onNetwork("tower", "windows", "100.64.0.7", true), onNetwork("unnumbered", "linux", "", true),
		{Name: "se-mma-wg-001", Address: "se-mma-wg-001.mullvad.ts.net", OS: "linux", Online: true},
	}
	all := []string{"devbox", "mini", "unnumbered", "attic"}
	without := func(name string) []string {
		return slices.DeleteFunc(slices.Clone(all), func(n string) bool { return n == name })
	}
	for _, c := range []struct {
		why   string
		added []string
		known []KnownHost
		want  []string
	}{
		{why: "nothing is added", want: all},
		{why: "by its full name", added: []string{"devbox.tail1.ts.net"}, want: without("devbox")},
		{why: "with a user and a port", added: []string{"me@DevBox.tail1.ts.net:2222"}, want: without("devbox")},
		{why: "by its short name", added: []string{"me@devbox"}, want: without("devbox")},
		{why: "by its number", added: []string{"me@100.64.0.3"}, want: without("mini")},
		{why: "an alias that leads there", added: []string{"work"}, known: []KnownHost{{"work", "100.64.0.3"}}, want: without("mini")},
		{why: "an alias that isn't added", known: []KnownHost{{"work", "mini.tail1.ts.net"}}, want: without("mini")},
		{why: "an alias by the same name", known: []KnownHost{{"devbox", "devbox"}}, want: without("devbox")},
		{why: "one of that name that is elsewhere", added: []string{"devbox"}, known: []KnownHost{{"devbox", "10.0.0.5"}}, want: all},
		{why: "another network's", added: []string{"me@devbox.example.com"}, want: all},
	} {
		if got := namesOf(Suggest(network, c.added, c.known)); !slices.Equal(got, c.want) {
			t.Errorf("%s: %v, want %v", c.why, got, c.want)
		}
	}
	if got := Suggest(nil, nil, nil); got == nil || len(got) > 0 {
		t.Errorf("no network: %v", got)
	}
}

func TestTheConfigSaysWhatItsAliasesStandFor(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	dir := filepath.Join(home, ".ssh")
	if err := os.Mkdir(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	for name, text := range map[string]string{
		"config": "Include more\nHost devbox\n  User me\nHost mini m\n  HostName=%h.tail1.ts.net\nHost *\n  HostName nowhere\n" +
			"Host mini\n  HostName second\nMatch user me\n  HostName matched\n",
		"more": "host build\n  hostname 100.64.0.9\n",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	want := []KnownHost{{"build", "100.64.0.9"}, {"devbox", "devbox"}, {"mini", "mini.tail1.ts.net"}, {"m", "m.tail1.ts.net"}}
	if got := KnownHosts(); !slices.Equal(got, want) {
		t.Errorf("%v, want %v", got, want)
	}
}
