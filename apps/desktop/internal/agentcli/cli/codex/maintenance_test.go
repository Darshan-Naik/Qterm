package codex

import "testing"

func TestCodexStandaloneHome(t *testing.T) {
	t.Setenv("CODEX_HOME", "/Users/u/.codex")
	cases := map[string]string{
		"/Users/u/.codex/releases/0.46.0/codex":                  "/Users/u/.codex",
		"/Users/u/.codex/bin/codex":                              "/Users/u/.codex",
		"/opt/homebrew/bin/codex":                                "",
		"/usr/local/lib/node_modules/@openai/codex/bin/codex.js": "",
	}
	for in, want := range cases {
		if got := codexStandaloneHome(in); got != want {
			t.Errorf("codexStandaloneHome(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestParseCodexLatest(t *testing.T) {
	if v := parseCodexLatest([]byte(`{"tag_name":"rust-v0.47.1"}`)); v != "0.47.1" {
		t.Fatalf("got %q", v)
	}
	if v := parseCodexLatest([]byte(`{"tag_name":"v0.47.1"}`)); v != "" {
		t.Fatalf("got %q", v)
	}
}
