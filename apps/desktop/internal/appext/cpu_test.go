package appext

import (
	"runtime"
	"testing"
	"time"
)

func TestSystemCPUPercentReadsOnThisPlatform(t *testing.T) {
	if runtime.GOOS != "darwin" && runtime.GOOS != "linux" {
		t.Skip("no system CPU reader here")
	}
	if _, ok := readCPUSample(); !ok {
		t.Fatal("no CPU sample")
	}
	// Burn a little CPU so the window is non-trivial.
	deadline := time.Now().Add(300 * time.Millisecond)
	for time.Now().Before(deadline) {
	}
	pct := systemCPUPercent()
	if pct <= 0 || pct > 100 {
		t.Fatalf("cpu = %.2f%%", pct)
	}
}
