//go:build !darwin

package appext

import "runtime"

func readPlatformCPU() (cpuSample, bool) {
	if runtime.GOOS == "linux" {
		return readProcStat()
	}
	return cpuSample{}, false
}
