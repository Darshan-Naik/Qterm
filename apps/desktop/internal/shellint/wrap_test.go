package shellint

import (
	"strings"
	"testing"
)

func TestWrapZshSetsZdotdir(t *testing.T) {
	args, env := Wrap("/bin/zsh", "/tmp/shellint", "/Users/ada")
	if len(args) != 1 || args[0] != "-l" {
		t.Fatalf("zsh should be a login shell: %v", args)
	}
	joined := strings.Join(env, "\n")
	if !strings.Contains(joined, "ZDOTDIR=/tmp/shellint/zdot") {
		t.Fatalf("env %v", env)
	}
	if !strings.Contains(joined, "QTERM_USER_ZDOTDIR=/Users/ada") {
		t.Fatalf("user zdot %v", env)
	}
}

func TestWrapBashRcfile(t *testing.T) {
	args, _ := Wrap("/bin/bash", "/tmp/shellint", "")
	if len(args) != 2 || args[0] != "--rcfile" || !strings.HasSuffix(args[1], "bash.rc") {
		t.Fatalf("args %v", args)
	}
}

func TestWrapWithoutMarks(t *testing.T) {
	for shell, want := range map[string]int{"/opt/homebrew/bin/fish": 1, "/bin/zsh": 1, "/opt/homebrew/bin/nu": 0, "powershell.exe": 0, "": 0} {
		if args, env := Wrap(shell, "", "/h"); len(args) != want || env != nil {
			t.Errorf("%s: %v %v", shell, args, env)
		}
	}
}
