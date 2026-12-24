package core

import "testing"

func TestSetTOMLTables(t *testing.T) {
	isOld := func(p []string) bool { return len(p) == 2 && p[0] == "plugins" && p[1] == "app@old" }
	want := []TOMLTable{
		{Path: []string{"plugins", "app@home"}, Body: "enabled = true"},
		{Path: []string{"markets", "home"}, Body: "at = 1", IfMissing: true},
	}
	for name, c := range map[string]struct{ src, out string }{
		"empty": {"", "[plugins.\"app@home\"]\nenabled = true\n\n[markets.home]\nat = 1\n"},
		"in place, notes and gaps kept": {
			"model = \"x\" # mine\n\n[markets.home]\nat = 9\n\n\n[plugins.\"app@home\"]\nenabled = false\n\n# about z\n[z]\na = [\n  1,\n]\n",
			"model = \"x\" # mine\n\n[markets.home]\nat = 9\n\n\n[plugins.\"app@home\"]\nenabled = true\n\n# about z\n[z]\na = [\n  1,\n]\n",
		},
		"old one dropped": {
			"[plugins.\"app@old\"]\nlist = [\"[z]\"]\n\n[z]\na = 1\n\n\n",
			"[z]\na = 1\n\n[plugins.\"app@home\"]\nenabled = true\n\n[markets.home]\nat = 1\n",
		},
	} {
		t.Run(name, func(t *testing.T) {
			got := setTOMLTables([]byte(c.src), isOld, want)
			if string(got) != c.out {
				t.Fatalf("got\n%s\nwant\n%s", got, c.out)
			}
			if again := setTOMLTables(got, isOld, want); string(again) != c.out {
				t.Fatalf("a second time changed it:\n%s", again)
			}
		})
	}
}
