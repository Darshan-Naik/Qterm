//go:build !windows

package main

import (
	"os"
	"os/exec"
	"os/signal"
	"syscall"
)

func termProcess(pid int) {
	_ = syscall.Kill(pid, syscall.SIGTERM)
}

func processAlive(pid int) bool {
	return syscall.Kill(pid, 0) == nil
}

func detachCmd(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
}

func notifyRetire(ch chan<- os.Signal) {
	signal.Notify(ch, syscall.SIGUSR1)
}
