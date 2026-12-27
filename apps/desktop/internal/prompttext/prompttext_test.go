package prompttext

import "testing"

func TestReadable(t *testing.T) {
	const closing = "\n(Address each comment. If you disagree with one, leave that code alone and say why.)"
	for name, tc := range map[string]struct{ in, want string }{
		"plain":            {"Fix the login page", "Fix the login page"},
		"session":          {"Carry on from @session:fix-login:3f2a-9b, please", "Carry on from @fix-login, please"},
		"project first":    {"@project:web:p1 needs tests", "@web needs tests"},
		"agent":            {"Give it to @agent:codex-gpt-5:codex/gpt-5.4.", "Give it to @codex-gpt-5."},
		"bracketed model":  {"Ask @agent:cursor:cursor/opus[effort=high,fast=true], then stop", "Ask @cursor, then stop"},
		"an address":       {"mail me@session:x:y", "mail me@session:x:y"},
		"a file":           {"Read @src/app.ts", "Read @src/app.ts"},
		"pull request":     {"Review https://github.com/acme/web/pull/12, then merge", "Review #12, then merge"},
		"pull request end": {"Review https://github.com/acme/web/pull/12", "Review #12"},
		"a page of one":    {"See https://github.com/acme/web/pull/12/files", "See https://github.com/acme/web/pull/12/files"},
		"with comments": {
			"Tidy up [comment 1] first\n\n[Review comments · 1]\n1. src/a.ts:3-9, in commit 1a2b3c4: rename this\n   | const a = 1" + closing,
			"Tidy up  first",
		},
		"one comment":   {"[Review comments · 1]\n1. src/a.ts:3 (before changes): why drop this?" + closing, "Review comment: why drop this?"},
		"only comments": {"[Review comments · 2]\n1. a.ts:3: one\n2. b.ts:4: two" + closing, "2 review comments"},
		"cut short":     {"[Review comments · 1]\n1. a.ts:3: one", "[Review comments · 1]\n1. a.ts:3: one"},
	} {
		if got := Readable(tc.in); got != tc.want {
			t.Errorf("%s: got %q, want %q", name, got, tc.want)
		}
	}
}
