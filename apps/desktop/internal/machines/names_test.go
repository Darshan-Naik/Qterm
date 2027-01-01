package machines

import (
	"encoding/json"
	"testing"
)

func TestNamesThereAndBack(t *testing.T) {
	n := names{"devbox"}
	for _, tc := range []struct{ here, there string }{
		{"/@devbox/home/me/api", "/home/me/api"},
		{"/@devbox", "/"},
		{"home@devbox", "home"},
		{"file:///%40devbox/home/me/a%20b.go", "file:///home/me/a%20b.go"},
		{"file:///%40other/home", "file:///%40other/home"},
		{"home@devbox:/@devbox/tmp", "home:/@devbox/tmp"},
		{"0b1c:/@devbox/home/me/api/.worktree/x", "0b1c:/home/me/api/.worktree/x"},
		// Somebody else's, or nobody's.
		{"/@devbox2/home", "/@devbox2/home"},
		{"/home/me", "/home/me"},
		{"home", "home"},
		{"home@devbox2", "home@devbox2"},
		{"look: /@devbox/x", "look: /@devbox/x"},
	} {
		if got := n.back(tc.here); got != tc.there {
			t.Errorf("back(%q) = %q, want %q", tc.here, got, tc.there)
		}
	}
}

func TestTaggedFilesInProse(t *testing.T) {
	n := names{"types"}
	for in, want := range map[string]string{
		"read /@types/home/me/a.go please":        "read /home/me/a.go please",
		"@file:a:/@types/home/a and /@types/b":    "@file:a:/home/a and /b",
		"see node_modules/@types/node/index.d.ts": "see node_modules/@types/node/index.d.ts",
		"/@typesetter/x":                          "/@typesetter/x",
	} {
		if got := n.backInText(in); got != want {
			t.Errorf("backInText(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestAnswersAreNamed(t *testing.T) {
	n := names{"devbox"}
	for _, tc := range []struct{ method, in, want string }{
		{"ListProjects", `[{"id":"p","path":"/srv/api","name":"/srv"}]`, `[{"id":"p","name":"/srv","path":"/@devbox/srv/api"}]`},
		{"ListSessions", `[{"cwd":"/a","projectId":"home"},{"cwd":"/a","projectId":"p"}]`, `[{"cwd":"/@devbox/a","projectId":"home@devbox"},{"cwd":"/@devbox/a","projectId":"p"}]`},
		// Inside a project, a path is relative and stays so.
		{"GetGitStatus", `{"files":[{"path":"src/a.go"}],"n":12345678901234567890}`, `{"files":[{"path":"src/a.go"}],"n":12345678901234567890}`},
		// What was said isn't a path, even when it starts like one.
		{"GetChatState", `{"items":[{"text":"/clear"}]}`, `{"items":[{"text":"/clear"}]}`},
		{"CheckoutAt", `"p:/srv/api/w"`, `"p:/@devbox/srv/api/w"`},
		{"FsResolveExisting", `["/a","b"]`, `["/@devbox/a","b"]`},
		{"LspRequest", `{"result":[{"uri":"file:///srv/a.go"}]}`, `{"result":[{"uri":"file:///%40devbox/srv/a.go"}]}`},
		{"GetChatState", `{"text":"file:///srv/a.go"}`, `{"text":"file:///srv/a.go"}`},
		{"RenameSession", `true`, `true`},
	} {
		if got := string(n.answer(tc.method, json.RawMessage(tc.in))); got != tc.want {
			t.Errorf("%s: got %s, want %s", tc.method, got, tc.want)
		}
	}
}

func TestSlug(t *testing.T) {
	taken := map[string]bool{"dev-box": true}
	has := func(id string) bool { return taken[id] }
	for in, want := range map[string]string{"Dev Box!": "dev-box-2", "10.0.0.4": "10-0-0-4", "机器": "machine", "--x--": "x"} {
		if got := slug(in, has); got != want {
			t.Errorf("slug(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestAddresses(t *testing.T) {
	for in, ok := range map[string]bool{
		"devbox": true, "me@10.0.0.4": true, "me@box.local:2222": true, "[::1]:22": true, "me@[fe80::1]": true,
		"": false, "-oProxyCommand=x": false, "me@-x": false, "a b": false, "box;rm": false, "$(x)": false, "ssh://box": false,
	} {
		if (CheckAddress(in) == nil) != ok {
			t.Errorf("CheckAddress(%q): ok = %v, want %v", in, !ok, ok)
		}
	}
	for in, want := range map[string]string{
		"devbox": "[-- devbox]", "me@box:2222": "[-p 2222 -- me@box]", "[::1]:22": "[-p 22 -- ::1]", "me@[fe80::1]": "[-- me@fe80::1]",
	} {
		if got := sprint(target(in)); got != want {
			t.Errorf("target(%q) = %s, want %s", in, got, want)
		}
	}
}
