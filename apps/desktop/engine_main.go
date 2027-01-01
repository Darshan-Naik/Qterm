//go:build engine

package main

import (
	"fmt"
	"os"
	"os/signal"
	"syscall"
	"time"

	"qterm/internal/appmode"
	"qterm/internal/config"
	"qterm/internal/hostlink"
)

// The same app with no window, for a machine the user connected: it keeps that
// machine's sessions, and the app on the user's own computer drives it. Built
// with -tags server, which leaves out the page and everything native.

const hosted = true

var appIcon []byte

func main() {
	if runCommand(os.Args) {
		return
	}
	command := ""
	if len(os.Args) > 1 {
		command = os.Args[1]
	}
	dir, err := config.DataDir()
	if err != nil {
		fail(err)
	}
	switch command {
	case "version":
		fmt.Println(appmode.AppVersion, hostlink.OwnBuild())
	case "attach":
		// The app's end of ssh: joins it to the host, starting that if need be.
		if err := hostlink.Attach(dir, hostlink.ServeDetached(dir), os.Stdin, os.Stdout); err != nil {
			fail(err)
		}
	case "running":
		if !hostlink.Running(dir) {
			os.Exit(1)
		}
	case "stop":
		if err := hostlink.Stop(dir); err != nil {
			fail(err)
		}
	case "serve", "web":
		if err := serve(dir, command == "web"); err != nil {
			fail(err)
		}
	default:
		fmt.Fprintln(os.Stderr, "usage: qterm-host serve | web | attach | running | stop | version")
		os.Exit(2)
	}
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "qterm-host:", err)
	os.Exit(1)
}

// serve runs the engine until it is told to end. With web it can be used from a
// browser on this computer too, at the address it prints.
func serve(dir string, web bool) error {
	release, err := hostlink.Hold(dir)
	if err != nil {
		return err
	}
	defer release()

	// What the connection that started it brought along ends with it.
	for _, name := range []string{"SSH_AUTH_SOCK", "SSH_CONNECTION", "SSH_CLIENT", "SSH_TTY"} {
		_ = os.Unsetenv(name)
	}

	app := NewApp()
	app.on = true
	app.makeDoor()

	app.startup()
	if err := app.host.Listen(dir); err != nil {
		app.shutdown()
		return err
	}
	fmt.Println("serving", dir)
	if web {
		address, err := app.webDoor.Open()
		if err != nil {
			return err
		}
		fmt.Println("open", address)
	}

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	retire := make(chan os.Signal, 1)
	signal.Notify(retire, syscall.SIGUSR1)
	select {
	case <-quit:
	case <-retire:
		// The app was installed here and takes over from this.
		for app.HostBusy() {
			select {
			case <-quit:
			case <-time.After(3 * time.Second):
				continue
			}
			break
		}
	}
	app.host.Close()
	app.shutdown()
	return nil
}
