package appext

import "testing"

func TestReclaimableMemoryReadsThePageSize(t *testing.T) {
	const vm = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                    100.
Pages inactive:                                999.
Pages purgeable:                                20.
"Translation faults":                     2455363478.
File-backed pages:                             300.
`
	if got := reclaimableMemory(vm); got != 420*16384 {
		t.Fatalf("got %d", got)
	}
}
