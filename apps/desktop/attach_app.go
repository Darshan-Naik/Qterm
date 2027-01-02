//go:build !engine

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"syscall"

	"qterm/internal/config"
	"qterm/internal/hostlink"
	"qterm/internal/update"
)

// attachToApp is what one of the user's other computers runs here over ssh: it
// joins that connection to the app, opening it behind everything else first if
// it isn't.
func attachToApp() {
	dir, err := config.DataDir()
	if err == nil {
		err = hostlink.Attach(dir, openApp, os.Stdin, os.Stdout)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "Qterm there:", err)
		os.Exit(1)
	}
}

func openApp() (func() error, error) {
	if runtime.GOOS == "linux" {
		if os.Getenv("DISPLAY") == "" && os.Getenv("WAYLAND_DISPLAY") == "" {
			return nil, fmt.Errorf("it isn't open")
		}
		exe, err := os.Executable()
		if err != nil {
			return nil, fmt.Errorf("it isn't open")
		}
		if resolved, rerr := filepath.EvalSymlinks(exe); rerr == nil {
			exe = resolved
		}
		cmd := exec.Command(exe)
		cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
		if err := cmd.Start(); err != nil {
			return nil, fmt.Errorf("it isn't open, and couldn't be started")
		}
		_ = cmd.Process.Release()
		return nil, nil
	}
	bundle, ok := update.RunningAppBundle()
	if !ok {
		return nil, fmt.Errorf("it isn't open")
	}
	// -g: whoever is at that computer isn't interrupted.
	if err := exec.Command("/usr/bin/open", "-g", bundle).Run(); err != nil {
		return nil, fmt.Errorf("it isn't open, and couldn't be. Log in on that Mac first")
	}
	return nil, nil
}
