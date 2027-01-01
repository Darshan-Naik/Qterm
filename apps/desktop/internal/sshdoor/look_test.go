//go:build darwin || linux

package sshdoor

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLook(t *testing.T) {
	me, ok := look(os.Getpid())
	exe, _ := os.Executable()
	if !ok || me.parent != os.Getppid() || me.root != (os.Geteuid() == 0) || me.name == "" {
		t.Errorf("itself: %+v, %v", me, ok)
	}
	if real, _ := filepath.EvalSymlinks(exe); filepath.IsAbs(me.name) && me.name != real && me.name != exe {
		t.Errorf("name = %s, want %s", me.name, exe)
	}
	first, ok := look(1)
	if !ok || !first.root {
		t.Errorf("the system's first process: %+v, %v", first, ok)
	}
	if _, ok := look(1 << 30); ok {
		t.Error("found a process there isn't")
	}
}
