//go:build !darwin && !linux

package sshdoor

func peerPID(int) int { return 0 }

func look(int) (proc, bool) { return proc{}, false }

func serves(proc) bool { return false }
