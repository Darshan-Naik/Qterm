package core

import (
	"path/filepath"
	"testing"
)

func TestAuthSpec(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	none := func(string) string { return "" }
	spec := AuthSpec{
		Files: []string{"~/.a/creds"}, JSONFiles: []string{"~/.a/auth.json"},
		JSONDirs: []string{"~/.a/accounts"}, EnvKeys: []string{"A_KEY"},
	}
	if got := (AuthSpec{}).Check(none); got.Status != AuthUnknown {
		t.Fatalf("%+v", got)
	}
	writeTestFile(t, filepath.Join(home, ".a/creds"), "")
	writeTestFile(t, filepath.Join(home, ".a/auth.json"), "{}")
	if got := spec.Check(none); got.Status != AuthNotSignedIn {
		t.Fatalf("%+v", got)
	}
	key := func(k string) string { return map[string]string{"A_KEY": "k"}[k] }
	if got := spec.Check(key); got.Status != AuthConnected || got.Detail != "API key" {
		t.Fatalf("%+v", got)
	}
	writeTestFile(t, filepath.Join(home, ".a/accounts/me.json"), "{}")
	if got := spec.Check(none); got.Status != AuthConnected {
		t.Fatalf("%+v", got)
	}
}
