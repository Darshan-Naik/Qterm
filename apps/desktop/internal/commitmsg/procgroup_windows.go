//go:build windows

package commitmsg

import "os/exec"

func setProcessGroup(_ *exec.Cmd) {}
