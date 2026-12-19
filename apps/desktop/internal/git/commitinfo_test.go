package git

import "testing"

func TestRemoteWebURL(t *testing.T) {
	cases := map[string]string{
		"https://github.com/acme/app.git":        "https://github.com/acme/app",
		"https://user@github.com/acme/app":       "https://github.com/acme/app",
		"git@github.com:acme/app.git":            "https://github.com/acme/app",
		"ssh://git@ghe.example.com:22/acme/app/": "https://ghe.example.com/acme/app",
		"/local/path":                            "",
	}
	for in, want := range cases {
		if got := remoteWebURL(in); got != want {
			t.Errorf("%s: got %q want %q", in, got, want)
		}
	}
}
