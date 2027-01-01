package machines

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestWhatADeniedMachineTakes(t *testing.T) {
	for said, want := range map[string]Refused{
		"me@10.0.0.5: Permission denied (publickey,password,keyboard-interactive).":          {SignIn: ByPassword, Login: "me@10.0.0.5"},
		"Warning: added.\r\nme@box: Permission denied (publickey,keyboard-interactive).\r\n": {SignIn: ByPassword, Login: "me@box"},
		"ubuntu@1.2.3.4: Permission denied (publickey).":                                     {SignIn: ByKey, Login: "ubuntu@1.2.3.4"},
		"Received disconnect: Too many authentication failures":                              {SignIn: ByKey},
	} {
		if got := notLetIn(said); got.SignIn != want.SignIn || got.Login != want.Login {
			t.Errorf("%q: %+v", said, got)
		}
	}
}

func TestTheKeyIsAddedOnceOnALineOfItsOwn(t *testing.T) {
	home := t.TempDir()
	file := filepath.Join(home, ".ssh", "authorized_keys")
	add := func(key string) {
		t.Helper()
		cmd := exec.Command("sh", "-c", allowScript)
		cmd.Env, cmd.Stdin = []string{"HOME=" + home, "PATH=" + os.Getenv("PATH")}, strings.NewReader(key+"\n")
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("%v: %s", err, out)
		}
	}
	add("ssh-ed25519 AAA me")
	if st, _ := os.Stat(file); st.Mode().Perm() != 0o600 {
		t.Errorf("others can read it: %v", st.Mode())
	}
	// Written by hand, without an end to its last line.
	_ = os.WriteFile(file, []byte("ssh-rsa OLD"), 0o600)
	add("ssh-ed25519 AAA me")
	add("ssh-ed25519 AAA me")
	if got, _ := os.ReadFile(file); string(got) != "ssh-rsa OLD\nssh-ed25519 AAA me\n" {
		t.Errorf("keys = %q", got)
	}
}

// fakeSSH stands in for ssh: -G says where its key is, and the rest is script.
func fakeSSH(t *testing.T, keyFile, script string) shell {
	t.Helper()
	path := filepath.Join(t.TempDir(), "ssh")
	body := "#!/bin/sh\nif [ \"$1\" = -G ]; then echo 'identityfile " + keyFile + "'; echo 'identitiesonly yes'; exit 0; fi\n" + script
	if err := os.WriteFile(path, []byte(body), 0o755); err != nil {
		t.Fatal(err)
	}
	return shell{program: path}
}

func TestPublicKey(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	usual := filepath.Join(home, ".ssh", "id_ed25519")
	key, err := fakeSSH(t, "~/.ssh/id_ed25519", "").publicKey(t.Context(), "box")
	if err != nil || !strings.HasPrefix(key, "ssh-ed25519 ") {
		t.Fatalf("with none, one is made: %q, %v", key, err)
	}
	again, err := fakeSSH(t, "~/.ssh/id_ed25519", "").publicKey(t.Context(), "box")
	if err != nil || strings.Fields(again)[1] != strings.Fields(key)[1] {
		t.Errorf("made over the one there was: %q, %v", again, err)
	}
	if out, err := exec.Command("ssh-keygen", "-p", "-P", "", "-N", "secret", "-f", usual).CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
	if _, err := fakeSSH(t, "~/.ssh/id_ed25519", "").publicKey(t.Context(), "box"); err == nil || !strings.Contains(err.Error(), "passphrase") {
		t.Errorf("one nobody can unlock: %v", err)
	}
	if _, err := fakeSSH(t, "/nowhere/key", "").publicKey(t.Context(), "box"); err == nil {
		t.Error("made a key where the config names another")
	}
}

func TestAllowAnswersOnlyForThePassword(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	// As ssh does: asks on its terminal, not on what it reads and writes.
	const ask = `case "$*" in *BatchMode=yes*) exit 0;; esac
case "$*" in *hunter2*) echo LEAKED >&2; exit 9;; esac
if env | grep -q hunter2; then echo LEAKED >&2; exit 9; fi
printf "me@box's password: " > /dev/tty; IFS= read -r p < /dev/tty
`
	for name, tc := range map[string]struct{ password, script, want string }{
		"right":      {"hunter2", ask + `[ "$p" = hunter2 ] && exit 0; echo "me@box: Permission denied (password)." >&2; exit 255`, ""},
		"wrong":      {"hunter3", ask + `[ "$p" = hunter2 ] && exit 0; echo "me@box: Permission denied (password)." >&2; exit 255`, "wasn't accepted"},
		"asks again": {"hunter3", ask + `printf 'Password: ' > /dev/tty; IFS= read -r p < /dev/tty; sleep 20`, "wasn't accepted"},
		"a code too": {"hunter2", ask + `printf 'Verification code: ' > /dev/tty; IFS= read -r p < /dev/tty; sleep 20`, "more than a password"},
		"keys only":  {"hunter2", `case "$*" in *BatchMode=yes*) exit 0;; esac; echo "me@box: Permission denied (publickey)." >&2; exit 255`, "doesn't take passwords"},
		"still no":   {"hunter2", `case "$*" in *BatchMode=yes*) echo "me@box: Permission denied (publickey,password)." >&2; exit 255;; esac; exit 0`, "still turns down"},
		"none given": {"", "exit 0", "Enter the password"},
		"two lines":  {"a\nb", "exit 0", "Enter the password"},
	} {
		err := fakeSSH(t, "~/.ssh/id_ed25519", tc.script).allow(t.Context(), "box", tc.password)
		if tc.want == "" && err != nil || tc.want != "" && (err == nil || !strings.Contains(err.Error(), tc.want)) {
			t.Errorf("%s: %v", name, err)
		}
		if r := (*Refused)(nil); errors.As(err, &r) {
			t.Errorf("%s: a refusal of its own", name)
		}
	}
}
