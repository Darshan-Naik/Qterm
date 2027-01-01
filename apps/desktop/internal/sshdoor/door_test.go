package sshdoor

import (
	"net"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestUnderSSH(t *testing.T) {
	sshd := "sshd"
	if runtime.GOOS == "darwin" {
		sshd = "/usr/libexec/sshd-session"
	}
	tree := map[int]proc{
		1:  {0, true, "/sbin/launchd"},
		10: {1, true, sshd},
		11: {10, false, "-zsh"},
		12: {11, false, "attach"},
		20: {1, false, "/Applications/Qterm.app/Contents/MacOS/q-term"},
		21: {20, false, "claude"},
		22: {21, false, "attach"},
		// Left its parent behind, so the system is above it.
		30: {1, false, "attach"},
		// Calls itself one, from a place anyone can write to.
		40: {1, false, "/tmp/sshd"},
		41: {40, false, "attach"},
		50: {50, false, "loop"},
	}
	look := func(pid int) (proc, bool) { p, ok := tree[pid]; return p, ok }
	for pid, want := range map[int]bool{12: true, 11: true, 22: false, 30: false, 41: false, 50: false, 99: false} {
		if got := underSSH(pid, look); got != want {
			t.Errorf("underSSH(%d) = %v, want %v", pid, got, want)
		}
	}
}

func TestALocalCallerIsTurnedAway(t *testing.T) {
	if os.Getenv("SSH_CONNECTION") != "" {
		t.Skip("run over ssh")
	}
	dir, err := os.MkdirTemp("/tmp", "door")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(dir)
	ln, err := net.Listen("unix", filepath.Join(dir, "s"))
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go func() { _, _ = net.Dial("unix", filepath.Join(dir, "s")) }()
	conn, err := ln.Accept()
	if err != nil {
		t.Fatal(err)
	}
	if Check(conn) == nil {
		t.Error("let in a program on this computer")
	}
}
