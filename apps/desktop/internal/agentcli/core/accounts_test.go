package core

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

func put(t *testing.T, path, text string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
}

func has(t *testing.T, path, want string) {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil || string(b) != want {
		t.Errorf("%s holds %q (%v), want %q", path, b, err, want)
	}
}

func accountHome(t *testing.T) (AccountHome, string) {
	root := t.TempDir()
	return AccountHome{Own: filepath.Join(root, "own"), Shared: []string{"settings", "skills/", "log"}, Made: []string{"talks"}}, filepath.Join(root, "account")
}

func TestAnAccountSharesWhatIsListedAndNothingElse(t *testing.T) {
	h, dir := accountHome(t)
	put(t, filepath.Join(h.Own, "settings"), "mine")
	put(t, filepath.Join(h.Own, "login"), "secret")
	for range 2 { // again changes nothing
		if err := h.Prepare(dir); err != nil {
			t.Fatal(err)
		}
	}
	has(t, filepath.Join(dir, "settings"), "mine")
	if _, err := os.Lstat(filepath.Join(dir, "login")); err == nil {
		t.Error("the login is in the other account's folder")
	}
	// What one account says, every one has.
	put(t, filepath.Join(dir, "talks", "1"), "hello")
	has(t, filepath.Join(h.Own, "talks", "1"), "hello")
	// A file that isn't there yet is made in the shared place.
	put(t, filepath.Join(dir, "log"), "line")
	has(t, filepath.Join(h.Own, "log"), "line")
	if st, _ := os.Stat(dir); st.Mode().Perm() != 0o700 {
		t.Errorf("the account's folder is open to others: %v", st.Mode())
	}
}

func TestAFileWrittenInALinksPlaceIsTakenBack(t *testing.T) {
	h, dir := accountHome(t)
	settings := filepath.Join(h.Own, "settings")
	put(t, settings, "before")
	if err := h.Prepare(dir); err != nil {
		t.Fatal(err)
	}
	replace := func(text string, at time.Time) {
		_ = os.Remove(filepath.Join(dir, "settings"))
		put(t, filepath.Join(dir, "settings"), text)
		_ = os.Chtimes(filepath.Join(dir, "settings"), at, at)
	}
	replace("after", time.Now().Add(time.Minute))
	if err := h.Prepare(dir); err != nil {
		t.Fatal(err)
	}
	has(t, settings, "after")
	has(t, filepath.Join(dir, "settings"), "after")
	has(t, filepath.Join(dir, "settings"+olderSuffix), "before")

	// The user's own is newer: it stands.
	replace("stale", time.Now().Add(-time.Hour))
	if err := h.Prepare(dir); err != nil {
		t.Fatal(err)
	}
	has(t, settings, "after")
	has(t, filepath.Join(dir, "settings"+olderSuffix), "stale")
}

func TestAFolderMadeInAnAccountIsTakenBack(t *testing.T) {
	h, dir := accountHome(t)
	if err := h.Prepare(dir); err != nil {
		t.Fatal(err)
	}
	put(t, filepath.Join(dir, "skills", "a"), "a")
	if err := h.Prepare(dir); err != nil {
		t.Fatal(err)
	}
	has(t, filepath.Join(h.Own, "skills", "a"), "a")
	has(t, filepath.Join(dir, "skills", "a"), "a")
}

func TestRemovingAnAccountLeavesWhatItShared(t *testing.T) {
	h, dir := accountHome(t)
	put(t, filepath.Join(h.Own, "talks", "1"), "hello")
	if err := h.Prepare(dir); err != nil {
		t.Fatal(err)
	}
	if err := os.RemoveAll(dir); err != nil {
		t.Fatal(err)
	}
	has(t, filepath.Join(h.Own, "talks", "1"), "hello")
}

func TestEnvChange(t *testing.T) {
	c := EnvChange{Set: map[string]string{"HOME_OF": "/a b"}, Unset: []string{"KEY"}}
	if got := c.Apply([]string{"KEY=1", "HOME_OF=/x", "A=1"}); !slices.Equal(got, []string{"A=1", "HOME_OF=/a b"}) {
		t.Errorf("applied: %v", got)
	}
	shell := func(vars map[string]string) Env { return func(k string) string { return vars[k] } }
	if got := c.Typed("agent", shell(map[string]string{"HOME_OF": "/a b"})); got != "agent" {
		t.Errorf("typed what is right already: %q", got)
	}
	if got := c.Typed("agent", shell(map[string]string{"KEY": "1"})); got != "env -u KEY HOME_OF='/a b' agent" {
		t.Errorf("typed: %q", got)
	}
	if got := (EnvChange{}).Typed("agent", nil); got != "agent" {
		t.Errorf("typed: %q", got)
	}
}
