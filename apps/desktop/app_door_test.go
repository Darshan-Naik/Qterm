package main

import (
	"net"
	"os"
	"path/filepath"
	"testing"
	"time"

	"qterm/internal/config"
	"qterm/internal/hostlink"
	"qterm/internal/project"
	ptymgr "qterm/internal/pty"
)

func TestTheAppTakesOverFromAHost(t *testing.T) {
	root := t.TempDir()
	hostDir, program := filepath.Join(root, "q-term-host"), filepath.Join(root, ".qterm", "qterm-host")
	for path, text := range map[string]string{
		filepath.Join(hostDir, "config.json"):          `{"projects":[{"id":"hp","name":"api","path":"` + root + `"}],"sessions":[{"id":"s1","name":"Work","projectId":"hp","cwd":"` + root + `"},{"id":"s2","projectId":"hp","archived":true}]}`,
		filepath.Join(hostDir, "scrollback", "s1.bin"): "before\r\n",
		filepath.Join(hostDir, "chat-images", "a.png"): "img",
		program: "#!/bin/sh\n",
	} {
		_ = os.MkdirAll(filepath.Dir(path), 0o755)
		if err := os.WriteFile(path, []byte(text), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("HOME", root)
	a := &App{store: config.NewTestStore(filepath.Join(root, "app", "config.json"))}
	_ = os.MkdirAll(filepath.Join(root, "app"), 0o755)
	a.projects = project.NewService(a.store)
	a.pty = ptymgr.NewManager("/bin/sh", func(string, []byte) {}, func(string, int) {})
	t.Cleanup(a.pty.CloseAll)
	_ = a.store.Update(func(cfg *config.AppConfig) { cfg.Projects = []config.ProjectMeta{{ID: "mine", Path: root}} })

	// Still at work: nothing is touched until it lets go.
	release, err := hostlink.Hold(hostDir)
	if err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(hostDir, "host.lock"), []byte("0"), 0o600) // nobody to signal
	done := make(chan struct{})
	go func() { a.takeInHostFrom(hostDir, program); close(done) }()
	time.Sleep(300 * time.Millisecond)
	if len(a.store.Get().Sessions) != 0 {
		t.Fatal("took from a host that was at work")
	}
	release()
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("never took over")
	}

	cfg := a.store.Get()
	if len(cfg.Projects) != 1 || len(cfg.Sessions) != 2 || cfg.Sessions[0].ID != "s1" || cfg.Sessions[0].ProjectID != "mine" {
		t.Errorf("projects %+v sessions %+v", cfg.Projects, cfg.Sessions)
	}
	if _, ok := a.pty.Get("s1"); !ok {
		t.Error("the session isn't open")
	}
	if _, ok := a.pty.Get("s2"); ok {
		t.Error("an archived one was opened")
	}
	for path, want := range map[string]bool{
		filepath.Join(root, "app", "scrollback", "s1.bin"): true, filepath.Join(root, "app", "chat-images", "a.png"): true,
		program: false, hostDir: false, hostDir + ".moved": true,
	} {
		if _, err := os.Stat(path); (err == nil) != want {
			t.Errorf("%s: there = %v, want %v", path, err == nil, want)
		}
	}
}

func TestTheDoorCanBeShut(t *testing.T) {
	a := &App{store: config.NewTestStore(filepath.Join(t.TempDir(), "config.json"))}
	a.makeDoor()
	near, _ := net.Pipe()
	if err := a.host.Admit(near); err == nil || err == errDoorShut {
		t.Errorf("open, a caller that isn't over ssh got %v", err)
	}
	if err := a.SaveOpenToMachines(false); err != nil {
		t.Fatal(err)
	}
	if err := a.host.Admit(near); err != errDoorShut {
		t.Errorf("shut, got %v", err)
	}
}
