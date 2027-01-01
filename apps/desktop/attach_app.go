//go:build !engine

package main

import (
	"fmt"
	"os"
	"os/exec"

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
