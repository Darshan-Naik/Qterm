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

// Readings must stay fresh however often they are taken: a cached answer
// would read as no CPU used.
func TestCPUSamplesAdvanceUnderRapidReads(t *testing.T) {
	if runtime.GOOS != "darwin" && runtime.GOOS != "linux" {
		t.Skip("no system CPU reader here")
	}
	for i := 0; i < 20; i++ {
		if _, ok := readCPUSample(); !ok {
			t.Fatal("no CPU sample")
		}
	}
	first, _ := readCPUSample()
	time.Sleep(200 * time.Millisecond)
	second, _ := readCPUSample()
	if second.total <= first.total {
		t.Fatalf("ticks did not advance: %d then %d", first.total, second.total)
	}
}
